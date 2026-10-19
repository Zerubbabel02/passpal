import { Skel } from "@/components/Skel";

export default function Loading() {
  return (
    <div className="pgf flex flex-col gap-4">
      <div className="flex items-center gap-3"><Skel w={40} h={40} r={14} /><Skel w={160} h={24} /></div>
      <Skel h={140} r={24} />
      <Skel h={72} r={22} />
      <Skel h={72} r={22} />
      <Skel h={72} r={22} />
    </div>
  );
}
