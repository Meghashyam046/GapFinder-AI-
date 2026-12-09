import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from './auth.ts';
import {
  getStore,
  nextId,
  nowIso,
  saveStore,
  UPLOAD_ROOT_DIR,
  type StoredChunk,
  type StoredCitation,
  type StoredGapReport,
  type StoredGapTopicItem,
  type StoredRevisionPlan,
  type StoredRevisionTask,
  type StoredUser,
} from './store.ts';

export const DEMO_EMAIL = process.env.DEMO_USER_EMAIL || 'alex.mercer@gapfinder.ai';
export const DEMO_PASSWORD = process.env.DEMO_USER_PASSWORD || 'DemoStudy2026!';

const DEMO_DOCS = [
  {
    filename: 'OS_Syllabus_2026.txt',
    document_type: 'syllabus' as const,
    content:
      'CS-301 Operating Systems Syllabus\n' +
      'Module 1: Process Scheduling & Concurrency — CPU scheduling algorithms (FCFS, SJF, Round Robin, ' +
      'Multilevel Feedback Queue), context switching overhead, and thread synchronization primitives.\n' +
      'Module 2: Virtual Memory & Paging — Demand paging, page fault handling, TLB hit ratios, Effective ' +
      "Access Time (EAT), page replacement algorithms (FIFO, Optimal, LRU), Belady's anomaly, and thrashing.\n" +
      "Module 3: Deadlocks & Synchronization — Coffman's four necessary conditions (mutual exclusion, " +
      "hold and wait, no preemption, circular wait), Banker's algorithm for deadlock avoidance, and semaphores.\n" +
      'Module 4: File Systems & I/O — Inode structures, indexed allocation, journaling file systems, ' +
      'and disk scheduling (SCAN, C-SCAN).',
  },
  {
    filename: 'Virtual_Memory_Notes.txt',
    document_type: 'notes' as const,
    content:
      'Lecture Notes: Virtual Memory & Paging\n' +
      'A page fault occurs when a process accesses a virtual page whose valid-invalid bit in the page table ' +
      'is marked invalid. The OS traps to the kernel, locates the page on backing store, loads it into a free ' +
      'physical frame, updates the page table, and restarts the faulting instruction.\n' +
      'Effective Access Time (EAT) = (1 - p) * ma + p * page_fault_time, where p is the page fault probability ' +
      'and ma is memory access time. Even a small fault rate p dramatically slows execution because disk I/O is ' +
      'orders of magnitude slower than RAM.\n' +
      "Belady's Anomaly occurs in FIFO page replacement when allocating more physical frames paradoxically " +
      "increases the number of page faults. Stack algorithms such as LRU and Optimal never suffer from Belady's Anomaly.\n" +
      'Thrashing occurs when a process spends more time paging than executing because its working set exceeds ' +
      'available physical frames.',
  },
  {
    filename: 'Past_Paper_2025.txt',
    document_type: 'past_paper' as const,
    content:
      'CS-301 Final Examination Past Paper (2025)\n' +
      'Q1 [Virtual Memory]: Calculate Effective Access Time if memory access is 100ns, page fault service time ' +
      "is 8ms, and fault rate is 0.001. Explain why FIFO exhibits Belady's anomaly while LRU does not.\n" +
      "Q2 [Deadlocks]: State all four Coffman conditions required for deadlock and explain how Banker's algorithm " +
      'maintains a safe sequence.\n' +
      'Q3 [Process Scheduling]: Compare Round Robin quantum size trade-offs between response time and context-switch overhead.\n' +
      'Q4 [Virtual Memory]: Define working-set thrashing and explain how local frame allocation mitigates it.\n' +
      'Q5 [File Systems]: Contrast contiguous, linked, and UNIX inode indexed allocation for random access.',
  },
];

function makeCitation(chunk: StoredChunk): StoredCitation {
  return {
    chunk_id: chunk.id,
    filename: chunk.filename,
    page_number: chunk.page_number,
    document_type: chunk.document_type,
    excerpt: chunk.content.slice(0, 180),
  };
}

export function ensureDemoUserSeeded(): StoredUser {
  const store = getStore();
  const existing = store.users.find((u) => u.email === DEMO_EMAIL);
  if (existing) return existing;

  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

  const demoUser: StoredUser = {
    id: nextId('users'),
    email: DEMO_EMAIL,
    full_name: 'Alex Mercer',
    hashed_password: hashPassword(DEMO_PASSWORD),
    target_exam: 'CS-301 Operating Systems Final',
    study_goal: 'Eliminate Virtual Memory & Deadlock gaps before final exams.',
    preferred_quiz_length: 6,
    is_demo: true,
    created_at: daysAgo(5),
    updated_at: nowIso(),
  };
  store.users.push(demoUser);

  const tSchedId = nextId('topics');
  const tVmId = nextId('topics');
  const tDeadlockId = nextId('topics');
  const tFsId = nextId('topics');
  const subVmEatId = nextId('topics');
  const subVmRepId = nextId('topics');

  const userDir = path.join(UPLOAD_ROOT_DIR, `user_${demoUser.id}`);
  fs.mkdirSync(userDir, { recursive: true });

  const docIds: number[] = [];
  const createdChunks: StoredChunk[] = [];
  const docTopicMap: Record<string, { tid: number; name: string }> = {
    'OS_Syllabus_2026.txt': { tid: tSchedId, name: 'Process Scheduling & Concurrency' },
    'Virtual_Memory_Notes.txt': { tid: tVmId, name: 'Virtual Memory & Paging' },
    'Past_Paper_2025.txt': { tid: tVmId, name: 'Virtual Memory & Paging' },
  };

  DEMO_DOCS.forEach((docSpec, idx) => {
    const filePath = path.join(userDir, `demo_${docSpec.filename}`);
    fs.writeFileSync(filePath, docSpec.content, 'utf-8');
    const docId = nextId('documents');
    docIds.push(docId);

    store.documents.push({
      id: docId,
      user_id: demoUser.id,
      filename: docSpec.filename,
      stored_path: filePath,
      file_type: 'txt',
      document_type: docSpec.document_type,
      file_size_bytes: Buffer.byteLength(docSpec.content, 'utf-8'),
      page_count: 1,
      chunk_count: 1,
      processing_status: 'indexed',
      error_message: null,
      created_at: daysAgo(5),
    });

    const mapped = docTopicMap[docSpec.filename];
    const chunkId = nextId('document_chunks');
    const chunk: StoredChunk = {
      id: chunkId,
      document_id: docId,
      user_id: demoUser.id,
      topic_id: mapped.tid,
      chroma_id: `u${demoUser.id}_d${docId}_c0`,
      filename: docSpec.filename,
      page_number: 1,
      document_type: docSpec.document_type,
      topic_name: mapped.name,
      subtopic_name: null,
      chunk_index: idx,
      content: docSpec.content,
      token_count: Math.round(docSpec.content.split(/\s+/).length * 1.3),
      embedding: [],
      created_at: daysAgo(5),
    };
    store.document_chunks.push(chunk);
    createdChunks.push(chunk);
  });

  store.topics.push(
    {
      id: tSchedId,
      user_id: demoUser.id,
      parent_topic_id: null,
      name: 'Process Scheduling & Concurrency',
      description: 'CPU scheduling algorithms, quantum tuning, and context switch trade-offs.',
      past_paper_frequency: 2,
      exam_weightage: 0.22,
      source_document_ids: docIds,
      created_at: daysAgo(5),
    },
    {
      id: tVmId,
      user_id: demoUser.id,
      parent_topic_id: null,
      name: 'Virtual Memory & Paging',
      description:
        "Demand paging, EAT calculations, Belady's anomaly, LRU vs FIFO, and thrashing.",
      past_paper_frequency: 5,
      exam_weightage: 0.4,
      source_document_ids: docIds,
      created_at: daysAgo(5),
    },
    {
      id: tDeadlockId,
      user_id: demoUser.id,
      parent_topic_id: null,
      name: 'Deadlocks & Synchronization',
      description: "Coffman conditions, Banker's algorithm safe states, and semaphores.",
      past_paper_frequency: 3,
      exam_weightage: 0.25,
      source_document_ids: docIds,
      created_at: daysAgo(5),
    },
    {
      id: tFsId,
      user_id: demoUser.id,
      parent_topic_id: null,
      name: 'File Systems & I/O',
      description: 'UNIX inode indexed allocation, journaling, and disk scheduling.',
      past_paper_frequency: 1,
      exam_weightage: 0.13,
      source_document_ids: docIds,
      created_at: daysAgo(5),
    },
    {
      id: subVmEatId,
      user_id: demoUser.id,
      parent_topic_id: tVmId,
      name: 'Page Faults & Effective Access Time',
      description: 'Page fault trap flow and EAT probability formula.',
      past_paper_frequency: 3,
      exam_weightage: 0.2,
      source_document_ids: docIds,
      created_at: daysAgo(5),
    },
    {
      id: subVmRepId,
      user_id: demoUser.id,
      parent_topic_id: tVmId,
      name: "Page Replacement & Belady's Anomaly",
      description: 'FIFO vs LRU stack properties and thrashing mitigation.',
      past_paper_frequency: 2,
      exam_weightage: 0.2,
      source_document_ids: docIds,
      created_at: daysAgo(5),
    },
  );

  const baselineAttemptId = nextId('quiz_attempts');
  store.quiz_attempts.push({
    id: baselineAttemptId,
    user_id: demoUser.id,
    topic_id: null,
    title: 'Initial Baseline Check',
    difficulty: 'diagnostic',
    total_questions: 2,
    score: 1.0,
    max_score: 2.0,
    accuracy_pct: 50.0,
    status: 'completed',
    started_at: daysAgo(4),
    completed_at: daysAgo(4),
  });

  const diagAttemptId = nextId('quiz_attempts');
  store.quiz_attempts.push({
    id: diagAttemptId,
    user_id: demoUser.id,
    topic_id: null,
    title: 'CS-301 Diagnostic Assessment',
    difficulty: 'diagnostic',
    total_questions: 6,
    score: 3.5,
    max_score: 6.0,
    accuracy_pct: 58.33,
    status: 'completed',
    started_at: daysAgo(1),
    completed_at: daysAgo(1),
  });

  const cSched = createdChunks[0];
  const cVm = createdChunks[1];
  const cPp = createdChunks[2];

  const qaSpecs = [
    {
      tid: tVmId,
      order: 1,
      type: 'mcq' as const,
      text: "Which page replacement algorithm can exhibit Belady's anomaly when given more physical frames?",
      options: ['LRU', 'Optimal', 'FIFO', 'Working-Set Clock'],
      correct: 'FIFO',
      student: 'LRU',
      isOk: false,
      score: 0.0,
      reason:
        "Incorrect. You selected 'LRU', whereas [Virtual_Memory_Notes.txt (p. 1)] explains FIFO exhibits Belady's anomaly while stack algorithms like LRU do not.",
      chunk: cVm,
    },
    {
      tid: tVmId,
      order: 2,
      type: 'short_answer' as const,
      text: 'Explain why even a tiny page fault rate p sharply degrades Effective Access Time (EAT).',
      options: null,
      correct:
        'Page fault service involves disk I/O which is orders of magnitude slower than RAM access time.',
      student: 'Because disk page-fault handling is slightly slower than cache hits.',
      isOk: false,
      score: 0.5,
      reason:
        'Partially correct: notes should emphasize that page fault service relies on backing-store disk I/O, which is orders of magnitude slower than RAM [Virtual_Memory_Notes.txt (p. 1)].',
      chunk: cVm,
    },
    {
      tid: tDeadlockId,
      order: 3,
      type: 'mcq' as const,
      text: "Which of the following is NOT one of Coffman's four necessary conditions for deadlock?",
      options: [
        'Mutual Exclusion',
        'Circular Wait',
        'Preemptive Scheduling',
        'Hold and Wait',
      ],
      correct: 'Preemptive Scheduling',
      student: 'Preemptive Scheduling',
      isOk: true,
      score: 1.0,
      reason:
        "Correct. Coffman's conditions require no preemption, not preemptive scheduling [OS_Syllabus_2026.txt (p. 1)].",
      chunk: cSched,
    },
    {
      tid: tDeadlockId,
      order: 4,
      type: 'mcq' as const,
      text: "How does Banker's algorithm prevent deadlocks during resource allocation?",
      options: [
        'By allowing circular wait with rollback',
        'By verifying a safe sequence exists before granting resources',
        'By preempting CPU registers every quantum',
        'By disabling mutual exclusion on files',
      ],
      correct: 'By verifying a safe sequence exists before granting resources',
      student: 'By allowing circular wait with rollback',
      isOk: false,
      score: 0.0,
      reason:
        "Incorrect. Banker's algorithm maintains a safe sequence for deadlock avoidance [Past_Paper_2025.txt (p. 1)].",
      chunk: cPp,
    },
    {
      tid: tSchedId,
      order: 5,
      type: 'mcq' as const,
      text: 'In Round Robin scheduling, making the time quantum too small primarily increases:',
      options: [
        'Starvation risk',
        'Context switching overhead',
        'External fragmentation',
        'Disk thrashing',
      ],
      correct: 'Context switching overhead',
      student: 'Context switching overhead',
      isOk: true,
      score: 1.0,
      reason:
        'Correct. Small quanta trade faster response time for higher context-switch overhead [Past_Paper_2025.txt (p. 1)].',
      chunk: cPp,
    },
    {
      tid: tFsId,
      order: 6,
      type: 'mcq' as const,
      text: 'Which allocation structure does UNIX use to support efficient random file access?',
      options: [
        'Contiguous table',
        'Linked list blocks',
        'Inode indexed allocation',
        'FIFO buffer',
      ],
      correct: 'Inode indexed allocation',
      student: 'Inode indexed allocation',
      isOk: true,
      score: 1.0,
      reason:
        'Correct. UNIX inodes use indexed allocation for random access [Past_Paper_2025.txt (p. 1)].',
      chunk: cPp,
    },
  ];

  for (const qa of qaSpecs) {
    const qid = nextId('quiz_questions');
    store.quiz_questions.push({
      id: qid,
      attempt_id: diagAttemptId,
      topic_id: qa.tid,
      question_order: qa.order,
      question_type: qa.type,
      question_text: qa.text,
      options_json: qa.options,
      correct_answer: qa.correct,
      rubric: null,
      citations_json: [makeCitation(qa.chunk)],
    });

    store.quiz_answers.push({
      id: nextId('quiz_answers'),
      attempt_id: diagAttemptId,
      question_id: qid,
      student_answer: qa.student,
      is_correct: qa.isOk,
      score: qa.score,
      max_score: 1.0,
      evaluation_reason: qa.reason,
      citation_summary: `${qa.chunk.filename} (p. ${qa.chunk.page_number})`,
      answered_at: daysAgo(1),
    });
  }

  const breakdown: StoredGapTopicItem[] = [
    {
      topic_id: tVmId,
      topic_name: 'Virtual Memory & Paging',
      accuracy: 25.0,
      status: 'weak',
      exam_weightage: 0.4,
      priority_score: 0.3,
      questions_answered: 2,
      correct_count: 0,
      reason:
        "Critical knowledge gap (25% accuracy across 2 questions, exam weightage 40%). Focus on Belady's anomaly in FIFO vs LRU and EAT disk I/O latency.",
      citations: [makeCitation(cVm)],
    },
    {
      topic_id: tDeadlockId,
      topic_name: 'Deadlocks & Synchronization',
      accuracy: 50.0,
      status: 'medium',
      exam_weightage: 0.25,
      priority_score: 0.125,
      questions_answered: 2,
      correct_count: 1,
      reason:
        "Partial mastery (50% accuracy across 2 questions); review Banker's algorithm safe-sequence verification.",
      citations: [makeCitation(cPp)],
    },
    {
      topic_id: tSchedId,
      topic_name: 'Process Scheduling & Concurrency',
      accuracy: 100.0,
      status: 'strong',
      exam_weightage: 0.22,
      priority_score: 0.0,
      questions_answered: 1,
      correct_count: 1,
      reason: 'Strong command (100% accuracy); light spaced reinforcement only.',
      citations: [makeCitation(cSched)],
    },
    {
      topic_id: tFsId,
      topic_name: 'File Systems & I/O',
      accuracy: 100.0,
      status: 'strong',
      exam_weightage: 0.13,
      priority_score: 0.0,
      questions_answered: 1,
      correct_count: 1,
      reason: 'Strong command (100% accuracy); light spaced reinforcement only.',
      citations: [makeCitation(cPp)],
    },
  ];

  const reportId = nextId('gap_reports');
  const report: StoredGapReport = {
    id: reportId,
    user_id: demoUser.id,
    attempt_id: diagAttemptId,
    overall_accuracy: 58.33,
    weak_count: 1,
    medium_count: 1,
    strong_count: 2,
    topics_breakdown: breakdown,
    summary_recommendation:
      'Overall diagnostic accuracy is 58.3% (1 Weak, 1 Medium, 2 Strong). Immediate study prescription: prioritize Virtual Memory & Paging, Deadlocks & Synchronization.',
    created_at: daysAgo(1),
  };
  store.gap_reports.push(report);

  const schedule: StoredRevisionTask[] = [
    {
      task_id: 'task-1-1',
      day: 1,
      topic_id: tVmId,
      topic_name: 'Virtual Memory & Paging',
      gap_status: 'weak',
      priority_score: 0.3,
      allocated_hours: 1.5,
      focus_mode: 'Deep Remediation',
      checklist: [
        "Open Explain Topic and review 'Virtual Memory & Paging' concepts from Virtual_Memory_Notes.txt (p. 1).",
        'Practice 2 EAT calculations using page fault service latency.',
        'Complete a targeted 5-question re-test on Virtual Memory & Paging.',
      ],
      completed: true,
    },
    {
      task_id: 'task-1-2',
      day: 1,
      topic_id: tDeadlockId,
      topic_name: 'Deadlocks & Synchronization',
      gap_status: 'medium',
      priority_score: 0.125,
      allocated_hours: 1.5,
      focus_mode: 'Targeted Reinforcement',
      checklist: [
        "Re-read Banker's algorithm safe-sequence steps in Past_Paper_2025.txt (p. 1).",
        "Practice tracing Coffman's 4 necessary conditions without notes.",
      ],
      completed: false,
    },
    {
      task_id: 'task-2-3',
      day: 2,
      topic_id: tVmId,
      topic_name: 'Virtual Memory & Paging',
      gap_status: 'weak',
      priority_score: 0.3,
      allocated_hours: 2.0,
      focus_mode: 'Deep Remediation',
      checklist: [
        "Contrast FIFO Belady's anomaly against LRU stack property.",
        'Review working-set thrashing and local frame allocation.',
      ],
      completed: false,
    },
    {
      task_id: 'task-3-4',
      day: 3,
      topic_id: tDeadlockId,
      topic_name: 'Deadlocks & Synchronization',
      gap_status: 'medium',
      priority_score: 0.125,
      allocated_hours: 1.5,
      focus_mode: 'Targeted Reinforcement',
      checklist: ['Solve past-paper deadlock avoidance safety check problems.'],
      completed: false,
    },
    {
      task_id: 'task-4-5',
      day: 4,
      topic_id: tSchedId,
      topic_name: 'Process Scheduling & Concurrency',
      gap_status: 'strong',
      priority_score: 0.0,
      allocated_hours: 1.0,
      focus_mode: 'Spaced Recall',
      checklist: ['Run rapid active-recall check on Round Robin quantum trade-offs.'],
      completed: false,
    },
    {
      task_id: 'task-5-6',
      day: 5,
      topic_id: tFsId,
      topic_name: 'File Systems & I/O',
      gap_status: 'strong',
      priority_score: 0.0,
      allocated_hours: 1.0,
      focus_mode: 'Spaced Recall',
      checklist: ['Verify UNIX inode indexed allocation vs linked allocation edge cases.'],
      completed: false,
    },
  ];

  const plan: StoredRevisionPlan = {
    id: nextId('revision_plans'),
    user_id: demoUser.id,
    gap_report_id: reportId,
    days_remaining: 5,
    hours_per_day: 3.0,
    total_hours: 15.0,
    schedule,
    completion_pct: 16.67,
    is_active: true,
    created_at: daysAgo(1),
    updated_at: nowIso(),
  };
  store.revision_plans.push(plan);

  const historyPts = [
    { at: daysAgo(4), acc: 45.0, mins: 35, rev: 0.0, tid: tVmId },
    { at: daysAgo(3), acc: 52.0, mins: 40, rev: 10.0, tid: tDeadlockId },
    { at: daysAgo(2), acc: 56.0, mins: 30, rev: 16.67, tid: tSchedId },
    { at: daysAgo(1), acc: 58.33, mins: 50, rev: 16.67, tid: tVmId },
  ];
  for (const pt of historyPts) {
    store.progress_history.push({
      id: nextId('progress_history'),
      user_id: demoUser.id,
      attempt_id: diagAttemptId,
      topic_id: pt.tid,
      recorded_accuracy: pt.acc,
      study_minutes: pt.mins,
      revision_completion_pct: pt.rev,
      recorded_at: pt.at,
    });
  }

  saveStore();
  return demoUser;
}
