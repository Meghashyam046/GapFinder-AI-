"""Demo student provisioning and sample diagnostic study workspace seeder."""

from datetime import timedelta
from pathlib import Path
from typing import List
import uuid

from sqlalchemy.orm import Session

from backend.authentication.password import hash_password
from backend.config import get_settings
from backend.database.base import utc_now
from backend.embeddings.gemini_embedder import gemini_embedder
from backend.gap_analysis.analyzer import gap_analyzer
from backend.models.document import (
    Document,
    DocumentChunk,
    DocumentType,
    ProcessingStatus,
)
from backend.models.progress import ProgressHistory
from backend.models.quiz import (
    QuestionType,
    QuizAnswer,
    QuizAttempt,
    QuizDifficulty,
    QuizQuestion,
    QuizStatus,
)
from backend.models.topic import Topic
from backend.models.user import User
from backend.rag.vector_store import vector_store
from backend.revision_plan.planner import revision_planner

_DEMO_DOCS = [
    (
        "OS_Syllabus_2026.txt",
        DocumentType.SYLLABUS,
        (
            "CS-301 Operating Systems Syllabus\n"
            "Module 1: Process Scheduling & Concurrency — CPU scheduling algorithms (FCFS, SJF, Round Robin, "
            "Multilevel Feedback Queue), context switching overhead, and thread synchronization primitives.\n"
            "Module 2: Virtual Memory & Paging — Demand paging, page fault handling, TLB hit ratios, Effective "
            "Access Time (EAT), page replacement algorithms (FIFO, Optimal, LRU), Belady's anomaly, and thrashing.\n"
            "Module 3: Deadlocks & Synchronization — Coffman's four necessary conditions (mutual exclusion, "
            "hold and wait, no preemption, circular wait), Banker's algorithm for deadlock avoidance, and semaphores.\n"
            "Module 4: File Systems & I/O — Inode structures, indexed allocation, journaling file systems, "
            "and disk scheduling (SCAN, C-SCAN)."
        ),
    ),
    (
        "Virtual_Memory_Notes.txt",
        DocumentType.NOTES,
        (
            "Lecture Notes: Virtual Memory & Paging\n"
            "A page fault occurs when a process accesses a virtual page whose valid-invalid bit in the page table "
            "is marked invalid. The OS traps to the kernel, locates the page on backing store, loads it into a free "
            "physical frame, updates the page table, and restarts the faulting instruction.\n"
            "Effective Access Time (EAT) = (1 - p) * ma + p * page_fault_time, where p is the page fault probability "
            "and ma is memory access time. Even a small fault rate p dramatically slows execution because disk I/O is "
            "orders of magnitude slower than RAM.\n"
            "Belady's Anomaly occurs in FIFO page replacement when allocating more physical frames paradoxically "
            "increases the number of page faults. Stack algorithms such as LRU and Optimal never suffer from Belady's Anomaly.\n"
            "Thrashing occurs when a process spends more time paging than executing because its working set exceeds "
            "available physical frames."
        ),
    ),
    (
        "Past_Paper_2025.txt",
        DocumentType.PAST_PAPER,
        (
            "CS-301 Final Examination Past Paper (2025)\n"
            "Q1 [Virtual Memory]: Calculate Effective Access Time if memory access is 100ns, page fault service time "
            "is 8ms, and fault rate is 0.001. Explain why FIFO exhibits Belady's anomaly while LRU does not.\n"
            "Q2 [Deadlocks]: State all four Coffman conditions required for deadlock and explain how Banker's algorithm "
            "maintains a safe sequence.\n"
            "Q3 [Process Scheduling]: Compare Round Robin quantum size trade-offs between response time and context-switch overhead.\n"
            "Q4 [Virtual Memory]: Define working-set thrashing and explain how local frame allocation mitigates it.\n"
            "Q5 [File Systems]: Contrast contiguous, linked, and UNIX inode indexed allocation for random access."
        ),
    ),
]


def ensure_demo_user_seeded(db: Session) -> User:
    """Create or return the pre-seeded Demo Student user with complete diagnostic data."""
    settings = get_settings()
    existing = db.query(User).filter(User.email == settings.demo_user_email).first()
    if existing is not None:
        return existing

    demo_user = User(
        email=settings.demo_user_email,
        full_name="Alex Mercer",
        hashed_password=hash_password(settings.demo_user_password),
        target_exam="CS-301 Operating Systems Final",
        study_goal="Eliminate Virtual Memory & Deadlock gaps before final exams.",
        preferred_quiz_length=6,
        is_demo=True,
    )
    db.add(demo_user)
    db.flush()

    # 1. Create Topics & Subtopics
    t_sched = Topic(
        user_id=demo_user.id,
        name="Process Scheduling & Concurrency",
        description="CPU scheduling algorithms, quantum tuning, and context switch trade-offs.",
        past_paper_frequency=2,
        exam_weightage=0.22,
        source_document_ids=[],
    )
    t_vm = Topic(
        user_id=demo_user.id,
        name="Virtual Memory & Paging",
        description="Demand paging, EAT calculations, Belady's anomaly, LRU vs FIFO, and thrashing.",
        past_paper_frequency=5,
        exam_weightage=0.40,
        source_document_ids=[],
    )
    t_deadlock = Topic(
        user_id=demo_user.id,
        name="Deadlocks & Synchronization",
        description="Coffman conditions, Banker's algorithm safe states, and semaphores.",
        past_paper_frequency=3,
        exam_weightage=0.25,
        source_document_ids=[],
    )
    t_fs = Topic(
        user_id=demo_user.id,
        name="File Systems & I/O",
        description="UNIX inode indexed allocation, journaling, and disk scheduling.",
        past_paper_frequency=1,
        exam_weightage=0.13,
        source_document_ids=[],
    )
    db.add_all([t_sched, t_vm, t_deadlock, t_fs])
    db.flush()

    sub_vm_eat = Topic(
        user_id=demo_user.id,
        parent_topic_id=t_vm.id,
        name="Page Faults & Effective Access Time",
        description="Page fault trap flow and EAT probability formula.",
        past_paper_frequency=3,
        exam_weightage=0.20,
    )
    sub_vm_rep = Topic(
        user_id=demo_user.id,
        parent_topic_id=t_vm.id,
        name="Page Replacement & Belady's Anomaly",
        description="FIFO vs LRU stack properties and thrashing mitigation.",
        past_paper_frequency=2,
        exam_weightage=0.20,
    )
    db.add_all([sub_vm_eat, sub_vm_rep])
    db.flush()

    # 2. Persist sample study documents and chunks
    user_dir = Path(settings.upload_dir) / f"user_{demo_user.id}"
    user_dir.mkdir(parents=True, exist_ok=True)

    created_chunks: List[DocumentChunk] = []
    doc_ids: List[int] = []
    chroma_ids: List[str] = []
    chroma_texts: List[str] = []
    chroma_metas: List[dict] = []

    topic_map_for_doc = {
        "OS_Syllabus_2026.txt": (t_sched.id, t_sched.name),
        "Virtual_Memory_Notes.txt": (t_vm.id, t_vm.name),
        "Past_Paper_2025.txt": (t_vm.id, t_vm.name),
    }

    for idx, (fname, doc_type, content) in enumerate(_DEMO_DOCS):
        file_path = user_dir / f"demo_{fname}"
        file_path.write_text(content, encoding="utf-8")

        doc = Document(
            user_id=demo_user.id,
            filename=fname,
            stored_path=str(file_path),
            file_type="txt",
            document_type=doc_type,
            file_size_bytes=len(content.encode("utf-8")),
            page_count=1,
            chunk_count=1,
            processing_status=ProcessingStatus.INDEXED,
        )
        db.add(doc)
        db.flush()
        doc_ids.append(doc.id)

        mapped_tid, mapped_tname = topic_map_for_doc[fname]
        chroma_id = f"u{demo_user.id}_d{doc.id}_c0_{uuid.uuid4().hex[:8]}"
        chunk = DocumentChunk(
            document_id=doc.id,
            user_id=demo_user.id,
            topic_id=mapped_tid,
            chroma_id=chroma_id,
            filename=fname,
            page_number=1,
            document_type=doc_type.value,
            topic_name=mapped_tname,
            chunk_index=idx,
            content=content,
            token_count=int(len(content.split()) * 1.3),
        )
        db.add(chunk)
        db.flush()
        created_chunks.append(chunk)
        chroma_ids.append(chroma_id)
        chroma_texts.append(content)
        chroma_metas.append(
            {
                "user_id": int(demo_user.id),
                "document_id": int(doc.id),
                "topic_id": int(mapped_tid),
                "filename": fname,
                "page_number": 1,
                "document_type": doc_type.value,
                "topic_name": mapped_tname,
                "chunk_index": idx,
            }
        )

    for topic in (t_sched, t_vm, t_deadlock, t_fs, sub_vm_eat, sub_vm_rep):
        topic.source_document_ids = doc_ids

    # Index demo vectors in ChromaDB if GEMINI_API_KEY is available.
    if settings.gemini_api_key:
        try:
            vectors = gemini_embedder.embed_documents(chroma_texts)
            if len(vectors) == len(chroma_ids):
                vector_store.add_chunks(
                    ids=chroma_ids,
                    embeddings=vectors,
                    documents=chroma_texts,
                    metadatas=chroma_metas,
                )
        except Exception:
            # Allow demo workspace provisioning even if upstream key quota is exhausted.
            pass

    # 3. Seed historical baseline quiz + recent diagnostic quiz
    now = utc_now()
    baseline_attempt = QuizAttempt(
        user_id=demo_user.id,
        title="Initial Baseline Check",
        difficulty=QuizDifficulty.DIAGNOSTIC,
        total_questions=2,
        score=1.0,
        max_score=2.0,
        accuracy_pct=50.0,
        status=QuizStatus.COMPLETED,
        started_at=now - timedelta(days=4),
        completed_at=now - timedelta(days=4),
    )
    db.add(baseline_attempt)
    db.flush()

    diag_attempt = QuizAttempt(
        user_id=demo_user.id,
        title="CS-301 Diagnostic Assessment",
        difficulty=QuizDifficulty.DIAGNOSTIC,
        total_questions=6,
        score=3.5,
        max_score=6.0,
        accuracy_pct=58.33,
        status=QuizStatus.COMPLETED,
        started_at=now - timedelta(days=1),
        completed_at=now - timedelta(days=1),
    )
    db.add(diag_attempt)
    db.flush()

    c_sched = created_chunks[0]
    c_vm = created_chunks[1]
    c_pp = created_chunks[2]

    def _cit(c: DocumentChunk) -> list[dict]:
        return [
            {
                "chunk_id": c.id,
                "filename": c.filename,
                "page_number": c.page_number,
                "document_type": c.document_type,
                "excerpt": c.content[:180],
            }
        ]

    demo_qas = [
        (
            t_vm.id,
            1,
            QuestionType.MCQ,
            "Which page replacement algorithm can exhibit Belady's anomaly when given more physical frames?",
            ["LRU", "Optimal", "FIFO", "Working-Set Clock"],
            "FIFO",
            "LRU",
            False,
            0.0,
            "Incorrect. You selected 'LRU', whereas [Virtual_Memory_Notes.txt (p. 1)] explains FIFO exhibits Belady's anomaly while stack algorithms like LRU do not.",
            c_vm,
        ),
        (
            t_vm.id,
            2,
            QuestionType.SHORT_ANSWER,
            "Explain why even a tiny page fault rate p sharply degrades Effective Access Time (EAT).",
            None,
            "Page fault service involves disk I/O which is orders of magnitude slower than RAM access time.",
            "Because disk page-fault handling is slightly slower than cache hits.",
            False,
            0.5,
            "Partially correct: notes should emphasize that page fault service relies on backing-store disk I/O, which is orders of magnitude slower than RAM [Virtual_Memory_Notes.txt (p. 1)].",
            c_vm,
        ),
        (
            t_deadlock.id,
            3,
            QuestionType.MCQ,
            "Which of the following is NOT one of Coffman's four necessary conditions for deadlock?",
            ["Mutual Exclusion", "Circular Wait", "Preemptive Scheduling", "Hold and Wait"],
            "Preemptive Scheduling",
            "Preemptive Scheduling",
            True,
            1.0,
            "Correct. Coffman's conditions require no preemption, not preemptive scheduling [OS_Syllabus_2026.txt (p. 1)].",
            c_sched,
        ),
        (
            t_deadlock.id,
            4,
            QuestionType.MCQ,
            "How does Banker's algorithm prevent deadlocks during resource allocation?",
            [
                "By allowing circular wait with rollback",
                "By verifying a safe sequence exists before granting resources",
                "By preempting CPU registers every quantum",
                "By disabling mutual exclusion on files",
            ],
            "By verifying a safe sequence exists before granting resources",
            "By allowing circular wait with rollback",
            False,
            0.0,
            "Incorrect. Banker's algorithm maintains a safe sequence for deadlock avoidance [Past_Paper_2025.txt (p. 1)].",
            c_pp,
        ),
        (
            t_sched.id,
            5,
            QuestionType.MCQ,
            "In Round Robin scheduling, making the time quantum too small primarily increases:",
            ["Starvation risk", "Context switching overhead", "External fragmentation", "Disk thrashing"],
            "Context switching overhead",
            "Context switching overhead",
            True,
            1.0,
            "Correct. Small quanta trade faster response time for higher context-switch overhead [Past_Paper_2025.txt (p. 1)].",
            c_pp,
        ),
        (
            t_fs.id,
            6,
            QuestionType.MCQ,
            "Which allocation structure does UNIX use to support efficient random file access?",
            ["Contiguous table", "Linked list blocks", "Inode indexed allocation", "FIFO buffer"],
            "Inode indexed allocation",
            "Inode indexed allocation",
            True,
            1.0,
            "Correct. UNIX inodes use indexed allocation for random access [Past_Paper_2025.txt (p. 1)].",
            c_pp,
        ),
    ]

    for (
        tid,
        order_num,
        qtype,
        qtext,
        opts,
        correct_ans,
        stud_ans,
        is_ok,
        sc,
        reason,
        cit_chunk,
    ) in demo_qas:
        q = QuizQuestion(
            attempt_id=diag_attempt.id,
            topic_id=tid,
            question_order=order_num,
            question_type=qtype,
            question_text=qtext,
            options_json=opts,
            correct_answer=correct_ans,
            citations_json=_cit(cit_chunk),
        )
        db.add(q)
        db.flush()

        db.add(
            QuizAnswer(
                attempt_id=diag_attempt.id,
                question_id=q.id,
                student_answer=stud_ans,
                is_correct=is_ok,
                score=sc,
                max_score=1.0,
                evaluation_reason=reason,
                citation_summary=f"{cit_chunk.filename} (p. {cit_chunk.page_number})",
                answered_at=now - timedelta(days=1),
            )
        )

    db.flush()

    # 4. Generate authentic Gap Report & Revision Plan from the diagnostic attempt
    report = gap_analyzer.generate_gap_report(
        db=db,
        user_id=demo_user.id,
        attempt_id=diag_attempt.id,
    )
    plan = revision_planner.generate_plan(
        db=db,
        user_id=demo_user.id,
        days_remaining=5,
        hours_per_day=3.0,
        gap_report_id=report.id,
    )

    # Mark first Day-1 task completed to show live revision progress
    if plan.schedule_json:
        first_task_id = plan.schedule_json[0]["task_id"]
        revision_planner.toggle_task(
            db=db,
            user_id=demo_user.id,
            plan_id=plan.id,
            task_id=first_task_id,
            completed=True,
            study_minutes=45,
        )

    # 5. Seed multi-day ProgressHistory series
    historical_points = [
        (now - timedelta(days=4), 45.0, 35, 0.0, t_vm.id),
        (now - timedelta(days=3), 52.0, 40, 10.0, t_deadlock.id),
        (now - timedelta(days=2), 56.0, 30, 18.0, t_sched.id),
        (now - timedelta(days=1), 58.33, 50, plan.completion_pct, t_vm.id),
    ]
    for rec_time, acc, mins, rev_pct, tid in historical_points:
        db.add(
            ProgressHistory(
                user_id=demo_user.id,
                topic_id=tid,
                recorded_accuracy=acc,
                study_minutes=mins,
                revision_completion_pct=rev_pct,
                recorded_at=rec_time,
            )
        )

    db.commit()
    db.refresh(demo_user)
    return demo_user
