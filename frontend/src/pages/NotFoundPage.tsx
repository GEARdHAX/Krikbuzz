import { Link } from "react-router-dom";
import { EmptyState } from "../components/state/EmptyState";

export function NotFoundPage() {
  return (
    <EmptyState illustration="error-404" title="Page not found" description="The page you are looking for does not exist.">
      <Link className="text-sm font-medium text-primary underline" to="/">Back to matches</Link>
    </EmptyState>
  );
}
