export function Skel({ w = "100%", h = 20, r = 12, className = "" }: { w?: string | number; h?: number; r?: number; className?: string }) {
  return <div className={`shim ${className}`} style={{ width: w, height: h, borderRadius: r, flex: "none" }} />;
}
