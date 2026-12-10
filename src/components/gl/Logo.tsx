import { Link } from "@tanstack/react-router";
import { useAuth } from "@/context/AuthContext";
import { BRAND_NAME, publicBrandName } from "@/lib/brand";

export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const { websiteConfig } = useAuth();
  const box = size === "lg" ? "h-11 w-11" : "h-9 w-9";
  const appName = publicBrandName(websiteConfig.branding.appName);
  const logoUrl = websiteConfig.branding.logoUrl;
  const isDefaultBrand = appName === BRAND_NAME;

  return (
    <Link to="/" className="group inline-flex items-center gap-2.5">
      <span
        className={`${box} relative grid shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-[#6d28d9] via-[#3b38d4] to-[#1e3a8a] shadow-glow transition-transform group-hover:scale-105`}
      >
        {logoUrl ? (
          <img src={logoUrl} alt={appName} className="h-full w-full object-cover" />
        ) : (
          <svg
            viewBox="0 0 32 32"
            className="h-[68%] w-[68%]"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M11.5 21.5C8.46 21.5 6 19.04 6 16C6 12.96 8.46 10.5 11.5 10.5C14.8 10.5 16.9 14.3 18.8 17.6C20.2 20 21.6 21.5 23.5 21.5C25.99 21.5 28 19.49 28 17C28 14.51 25.99 12.5 23.5 12.5C21.7 12.5 20.3 13.7 19.2 15.3"
              stroke="white"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="23.5" cy="9.5" r="2" fill="#93c5fd" />
          </svg>
        )}
      </span>
      <span
        className={`font-display font-bold tracking-tight ${size === "lg" ? "text-2xl" : "text-lg"}`}
      >
        {isDefaultBrand ? (
          <>
            Random <span className="text-[#60a5fa]">Loop</span>
          </>
        ) : (
          appName
        )}
      </span>
    </Link>
  );
}
