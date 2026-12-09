"""Personalized exam-weighted revision schedule generator and task tracker."""

from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from backend.database.base import utc_now
from backend.models.gap_report import GapReport
from backend.models.progress import ProgressHistory, RevisionPlan
from backend.utils.exceptions import ResourceNotFoundError, ValidationError


def _build_task_checklist(topic_item: Dict[str, Any], focus_mode: str) -> List[str]:
    """Generate concrete, citation-anchored study actions for a schedule block."""
    topic_name = topic_item["topic_name"]
    citations = topic_item.get("citations") or []
    source_ref = (
        f"{citations[0].get('filename', 'Uploaded Notes')} (p. {citations[0].get('page_number', 1)})"
        if citations
        else "your uploaded study material"
    )

    if focus_mode == "Deep Remediation":
        return [
            f"Open Explain Topic and review '{topic_name}' concepts from {source_ref}.",
            f"Write concise summary notes for missed mechanisms in {topic_name}.",
            f"Complete a targeted 5-question diagnostic re-test on {topic_name}.",
        ]
    if focus_mode == "Targeted Reinforcement":
        return [
            f"Re-read highlighted sections on '{topic_name}' in {source_ref}.",
            f"Practice 2 short-answer explanations on {topic_name} without notes.",
        ]
    return [
        f"Run a rapid active-recall check on '{topic_name}' key definitions.",
        f"Verify any past-paper edge cases referencing {source_ref}.",
    ]


class RevisionPlanner:
    """Builds and tracks exam-weighted daily revision schedules."""

    def generate_plan(
        self,
        db: Session,
        user_id: int,
        days_remaining: int,
        hours_per_day: float,
        gap_report_id: Optional[int] = None,
    ) -> RevisionPlan:
        """Allocate study hours across remaining days prioritizing Weak & high-weightage topics."""
        if gap_report_id is not None:
            gap_report = (
                db.query(GapReport)
                .filter(GapReport.id == gap_report_id, GapReport.user_id == user_id)
                .first()
            )
            if gap_report is None:
                raise ResourceNotFoundError("Selected Gap Report was not found.")
        else:
            gap_report = (
                db.query(GapReport)
                .filter(GapReport.user_id == user_id)
                .order_by(GapReport.created_at.desc())
                .first()
            )

        if gap_report is None or not gap_report.topics_breakdown_json:
            raise ValidationError(
                "Generate a Gap Report from a completed diagnostic quiz before creating a revision plan."
            )

        breakdown = sorted(
            gap_report.topics_breakdown_json,
            key=lambda item: (-float(item.get("priority_score", 0.0)), float(item.get("accuracy", 0.0))),
        )
        total_hours = round(days_remaining * hours_per_day, 2)

        # Compute allocation weights: boost weak/medium topics by priority_score while reserving
        # minimal spaced-recall time for strong topics.
        weights: List[float] = []
        for item in breakdown:
            status = item.get("status", "medium")
            priority = max(0.05, float(item.get("priority_score", 0.1)))
            if status == "weak":
                weights.append(priority * 2.2)
            elif status == "medium":
                weights.append(priority * 1.4)
            else:
                weights.append(max(0.06, priority * 0.5))

        weight_sum = sum(weights) or 1.0
        topic_hours = [
            max(0.5, round((w / weight_sum) * total_hours * 2) / 2)
            for w in weights
        ]

        # Normalize allocated hours so the plan stays tightly aligned with total_hours.
        scale = total_hours / (sum(topic_hours) or 1.0)
        remaining_by_topic: List[tuple[Dict[str, Any], float]] = [
            (item, max(0.5, round(hrs * scale * 2) / 2))
            for item, hrs in zip(breakdown, topic_hours)
        ]

        schedule: List[Dict[str, Any]] = []
        task_counter = 1
        # Distribute topic blocks across days 1..days_remaining, front-loading weak topics.
        day_loads: Dict[int, float] = {day: 0.0 for day in range(1, days_remaining + 1)}

        for topic_item, hours_needed in remaining_by_topic:
            status = topic_item.get("status", "medium")
            focus_mode = (
                "Deep Remediation"
                if status == "weak"
                else ("Targeted Reinforcement" if status == "medium" else "Spaced Recall")
            )
            hours_left = hours_needed

            # Start weak topics on Day 1, medium from early/mid days, strong toward final days.
            preferred_days = list(range(1, days_remaining + 1))
            if status == "strong" and days_remaining > 2:
                preferred_days = list(range(days_remaining, 0, -1))

            for day in preferred_days:
                if hours_left <= 0:
                    break
                capacity = round(hours_per_day - day_loads[day], 2)
                if capacity < 0.5:
                    continue

                block_hours = min(hours_left, capacity, max(1.0, round(hours_per_day / 2, 1)))
                block_hours = round(max(0.5, block_hours) * 2) / 2
                if block_hours > capacity:
                    block_hours = capacity

                schedule.append(
                    {
                        "task_id": f"task-{day}-{task_counter}",
                        "day": day,
                        "topic_id": topic_item.get("topic_id"),
                        "topic_name": topic_item["topic_name"],
                        "gap_status": status,
                        "priority_score": float(topic_item.get("priority_score", 0.0)),
                        "allocated_hours": round(block_hours, 2),
                        "focus_mode": focus_mode,
                        "checklist": _build_task_checklist(topic_item, focus_mode),
                        "completed": False,
                    }
                )
                task_counter += 1
                day_loads[day] = round(day_loads[day] + block_hours, 2)
                hours_left = round(hours_left - block_hours, 2)

            # If remaining fractional hours remain and days are full, append to lightest day.
            if hours_left >= 0.5:
                lightest_day = min(day_loads, key=lambda d: day_loads[d])
                schedule.append(
                    {
                        "task_id": f"task-{lightest_day}-{task_counter}",
                        "day": lightest_day,
                        "topic_id": topic_item.get("topic_id"),
                        "topic_name": topic_item["topic_name"],
                        "gap_status": status,
                        "priority_score": float(topic_item.get("priority_score", 0.0)),
                        "allocated_hours": round(hours_left, 2),
                        "focus_mode": focus_mode,
                        "checklist": _build_task_checklist(topic_item, focus_mode),
                        "completed": False,
                    }
                )
                task_counter += 1
                day_loads[lightest_day] = round(day_loads[lightest_day] + hours_left, 2)

        schedule.sort(key=lambda t: (t["day"], -t["priority_score"]))

        # Deactivate prior plans for this user.
        db.query(RevisionPlan).filter(
            RevisionPlan.user_id == user_id,
            RevisionPlan.is_active.is_(True),
        ).update({"is_active": False})

        plan = RevisionPlan(
            user_id=user_id,
            gap_report_id=gap_report.id,
            days_remaining=days_remaining,
            hours_per_day=hours_per_day,
            total_hours=total_hours,
            schedule_json=schedule,
            completion_pct=0.0,
            is_active=True,
        )
        db.add(plan)
        db.commit()
        db.refresh(plan)
        return plan

    def toggle_task(
        self,
        db: Session,
        user_id: int,
        plan_id: int,
        task_id: str,
        completed: bool,
        study_minutes: Optional[int] = None,
    ) -> RevisionPlan:
        """Toggle a revision task's completion status and log progress history."""
        plan = (
            db.query(RevisionPlan)
            .filter(RevisionPlan.id == plan_id, RevisionPlan.user_id == user_id)
            .first()
        )
        if plan is None:
            raise ResourceNotFoundError("Revision plan was not found.")

        updated_schedule: List[Dict[str, Any]] = []
        matched_task: Optional[Dict[str, Any]] = None
        for task in plan.schedule_json or []:
            copy_task = dict(task)
            if copy_task.get("task_id") == task_id:
                copy_task["completed"] = completed
                matched_task = copy_task
            updated_schedule.append(copy_task)

        if matched_task is None:
            raise ResourceNotFoundError("Specified revision task was not found in this plan.")

        completed_count = sum(1 for t in updated_schedule if t.get("completed"))
        total_tasks = len(updated_schedule) or 1
        completion_pct = round((completed_count / total_tasks) * 100.0, 2)

        plan.schedule_json = updated_schedule
        plan.completion_pct = completion_pct
        plan.updated_at = utc_now()

        if completed:
            latest_report = (
                db.query(GapReport)
                .filter(GapReport.user_id == user_id)
                .order_by(GapReport.created_at.desc())
                .first()
            )
            baseline_accuracy = latest_report.overall_accuracy if latest_report else 0.0
            logged_minutes = (
                study_minutes
                if study_minutes is not None
                else int(float(matched_task.get("allocated_hours", 0.5)) * 60)
            )
            db.add(
                ProgressHistory(
                    user_id=user_id,
                    topic_id=matched_task.get("topic_id"),
                    recorded_accuracy=baseline_accuracy,
                    study_minutes=max(0, logged_minutes),
                    revision_completion_pct=completion_pct,
                    recorded_at=utc_now(),
                )
            )

        db.commit()
        db.refresh(plan)
        return plan


revision_planner = RevisionPlanner()
