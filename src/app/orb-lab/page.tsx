// TEMPORARY visual test page for the orb renderer — delete before finishing.
import { Orb, OrbFallback } from "@/components/brand/Orb";

export default function OrbLab() {
  return (
    <div className="grid min-h-dvh grid-cols-2 items-center gap-6 bg-paper p-6">
      <div className="relative aspect-square w-full">
        <Orb className="size-full" />
      </div>
      <div className="relative aspect-square w-full">
        <OrbFallback />
      </div>
    </div>
  );
}
