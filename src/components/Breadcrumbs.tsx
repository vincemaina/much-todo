import type { Task } from "../types";

interface Props {
  trail: Task[];
  onNavigate: (id: string | null) => void;
}

/** The zoom-in path shown above the outline, e.g. All › Project › Subtask. */
export function Breadcrumbs({ trail, onNavigate }: Props) {
  if (trail.length === 0) return null;

  return (
    <nav className="breadcrumbs" aria-label="Location">
      <button className="crumb" onClick={() => onNavigate(null)}>
        All
      </button>
      {trail.map((task, i) => {
        const isLast = i === trail.length - 1;
        return (
          <span key={task.id} className="crumb-group">
            <span className="crumb-sep">›</span>
            <button
              className={isLast ? "crumb crumb-current" : "crumb"}
              onClick={() => onNavigate(task.id)}
              disabled={isLast}
            >
              {task.text || "Untitled"}
            </button>
          </span>
        );
      })}
    </nav>
  );
}
