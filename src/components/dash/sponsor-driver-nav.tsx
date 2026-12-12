import { Link } from "@tanstack/react-router";
import { driverName, sponsorDrivers } from "@/lib/sponsor-drivers";
import { Button } from "@/components/ui/button";
export function SponsorDriverNav({
  driver,
  area = "offers",
}: {
  driver?: string;
  area?: "offers" | "revenue" | "connect";
}) {
  return (
    <nav aria-label="Pilotes sponsors" className="flex flex-wrap gap-2">
      {sponsorDrivers.map((d) => (
        <Button key={d} size="sm" variant={driver === d ? "default" : "outline"} asChild>
          {area === "revenue" ? (
            <Link to="/dashboard/finance/sponsors/$driver" params={{ driver: d }}>
              {driverName(d)}
            </Link>
          ) : area === "connect" ? (
            <Link to="/dashboard/templates/$driver/connect" params={{ driver: d }}>
              {driverName(d)}
            </Link>
          ) : (
            <Link to="/dashboard/templates/$driver" params={{ driver: d }}>
              {driverName(d)}
            </Link>
          )}
        </Button>
      ))}
    </nav>
  );
}
