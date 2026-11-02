import "server-only";

// Server only: online session rooms with Daily (daily.co). All of it lives here, so changing provider later is a
// small job. Rooms need DAILY_API_KEY plus DAILY_ROOMS_ON=1, which is set only after the real-phone call test passes.
// Until then the Join button stays off and the tutor's Google Meet box is the way in.
const API = "https://api.daily.co/v1";
export const roomsOn = () => !!process.env.DAILY_API_KEY && process.env.DAILY_ROOMS_ON === "1";

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${API}${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.DAILY_API_KEY}` } });
  if (!res.ok) throw new Error(`Daily ${path}: ${res.status}`);
  return res.json();
}

// A private room only these two can enter, with the camera off at the start to save data. Nothing is recorded,
// and the room's own chat is off because conversations stay in PassPal's chat.
export async function createRoom(closesAt: number) {
  const r = await call("/rooms", { method: "POST", body: JSON.stringify({ privacy: "private", properties: {
    exp: Math.floor(closesAt / 1000), eject_at_room_exp: true, max_participants: 2, start_video_off: true, enable_chat: false,
  } }) });
  return { name: r.name as string, url: r.url as string };
}

export async function joinToken(room: string, userId: string, userName: string, closesAt: number) {
  const r = await call("/meeting-tokens", { method: "POST", body: JSON.stringify({ properties: {
    room_name: room, user_id: userId, user_name: userName, exp: Math.floor(closesAt / 1000), start_video_off: true,
  } }) });
  return r.token as string;
}

// Who joined and for how long, which settles no-show disputes.
export async function roomLog(room: string) {
  const r = await call(`/meetings?room=${encodeURIComponent(room)}`);
  return (r.data ?? []) as unknown[];
}
