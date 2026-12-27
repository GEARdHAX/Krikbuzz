const TEAM_TO_ISO: Record<string, string> = {
  IND: "in",
  AUS: "au",
  ENG: "gb-eng",
  PAK: "pk",
  SA: "za",
  NZ: "nz",
  SL: "lk",
  BAN: "bd",
  AFG: "af",
  WI: "jm",
  IRE: "ie",
  ZIM: "zw",
  NED: "nl",
  SCO: "gb-sct",
};

interface TeamFlagProps {
  team: string;
  size?: "sm" | "md";
}

export function TeamFlag({ team, size = "sm" }: TeamFlagProps) {
  const iso = TEAM_TO_ISO[team.toUpperCase()];
  const width = size === "md" ? 28 : 20;
  const height = size === "md" ? 20 : 14;

  if (!iso) {
    return (
      <span
        className="inline-flex items-center justify-center rounded-sm border border-line bg-muted px-1 text-[10px] font-semibold text-ink"
        style={{ height }}
      >
        {team.slice(0, 3).toUpperCase()}
      </span>
    );
  }

  return (
    <img
      src={`https://flagcdn.com/w40/${iso}.png`}
      alt={`${team} flag`}
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      className="shrink-0 rounded-[2px] border border-white/15 object-cover"
      style={{ width, height, imageRendering: "auto" }}
    />
  );
}
