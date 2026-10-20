import { Skel } from "@/components/Skel";

// Skeleton shown instantly while a tab loads (blueprint p.23), so a tap always feels answered.
export default function Loading() {
  return (
    <div className="pg flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Skel w={46} h={46} r={23} />
        <div className="flex flex-col gap-2" style={{ flex: 1 }}><Skel w={70} h={10} /><Skel w={130} h={18} /></div>
        <Skel w={64} h={38} r={19} /><Skel w={64} h={38} r={19} />
      </div>
      <Skel h={158} r={28} />
      <Skel h={100} r={24} />
      <Skel w={90} h={18} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3"><Skel h={112} r={22} /><Skel h={112} r={22} /><Skel h={112} r={22} /><Skel h={112} r={22} /></div>
    </div>
  );
}
