import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import {
  restoreWicketAlerts,
  turnOffWicketAlerts,
  turnOnWicketAlerts,
  wicketAlertsSupported,
} from "../../lib/wicketAlerts";

interface WicketAlertButtonProps {
  matchId: string;
}

// Turns wicket alerts on or off for one match. Works even when the tab is closed,
// as long as the browser is running.
export function WicketAlertButton({ matchId }: WicketAlertButtonProps) {
  const [supported] = useState(() => wicketAlertsSupported());
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

  // When the page opens, pick up an existing subscription for this match.
  useEffect(() => {
    if (!supported) {
      return;
    }
    restoreWicketAlerts(matchId)
      .then(setEnabled)
      .catch(() => setEnabled(false));
  }, [matchId, supported]);

  async function handleClick() {
    setBusy(true);
    try {
      if (enabled) {
        await turnOffWicketAlerts(matchId);
        setEnabled(false);
        toast.success("Wicket alerts are off for this match.");
      } else {
        await turnOnWicketAlerts(matchId);
        setEnabled(true);
        toast.success("You will get an alert for every wicket.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Wicket alerts could not be changed.");
    } finally {
      setBusy(false);
    }
  }

  if (!supported) {
    return <p className="text-xs text-neutral-600">Wicket alerts are not supported in this browser.</p>;
  }

  return (
    <Button
      variant={enabled ? "default" : "outline"}
      size="sm"
      aria-pressed={enabled}
      disabled={busy}
      onClick={handleClick}
    >
      {enabled ? <BellOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Bell className="h-3.5 w-3.5" aria-hidden="true" />}
      {enabled ? "Wicket alerts on" : "Wicket alerts"}
    </Button>
  );
}
