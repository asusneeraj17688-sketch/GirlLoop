import { Link } from "@tanstack/react-router";

export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const box = size === "lg" ? "h-10 w-10" : "h-8 w-8";
  return (
    <Link to="/" className="flex items-center gap-2">
      <span className={`${box} grid place-items-center rounded-xl bg-gradient-brand shadow-glow`}>
        <svg
          viewBox="0 0 24 24"
          className="h-1/2 w-1/2"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        >
          <path d="M7 12a5 5 0 1 0 5-5" className="text-primary-foreground" />
          <path d="M17 12a5 5 0 1 0-5 5" className="text-primary-foreground" opacity=".6" />
        </svg>
      </span>
      <span
        className={`font-display font-bold tracking-tight ${size === "lg" ? "text-2xl" : "text-lg"}`}
      >
        GirlLoop
      </span>
    </Link>
  );
}
