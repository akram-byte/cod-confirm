import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { C, FONT, FONT_AR } from "../theme";
import { Card, clamp, G, Headline, Money, p, press } from "../ad/Ad";
import { Caption } from "../components/Caption";
import { IconCheck, IconTruck } from "../components/Icons";
import type { SceneProps } from "./scenes";

/**
 * Demo-only courier scenes. One install talks to one courier (the seller's own account),
 * so the video sends a batch to Yalidine, then shows the same click with ZR Express.
 */

type Order = { t: string; s: string; n: number; track: string };
const ROUND = 114;
const ROUNDS: { courier: string; orders: Order[] }[] = [
  {
    courier: "Yalidine",
    orders: [
      { t: "#217 · ياسين بن علي", s: "وهران", n: 2200, track: "YAL-48291736" },
      { t: "#218 · مريم بن علي", s: "سطيف", n: 3900, track: "YAL-48291742" },
      { t: "#178 · أنيس شريف", s: "وهران", n: 7650, track: "YAL-48291755" },
    ],
  },
  {
    courier: "ZR Express",
    orders: [
      { t: "#221 · سارة مزيان", s: "قسنطينة", n: 4500, track: "ZR-5539021" },
      { t: "#224 · كريم حداد", s: "البليدة", n: 2900, track: "ZR-5539034" },
    ],
  },
];

const BOX_Y = 1170;

const SendRound: React.FC<{ f: number; courier: string; orders: Order[]; last: boolean }> = ({ f, courier, orders, last }) => {
  const out = last ? 0 : p(f, ROUND - 14, 12);
  const btnIn = p(f, 22, 14);
  const btnOut = p(f, 46, 10);
  const boxIn = p(f, 26, 20);
  return (
    <AbsoluteFill style={{ opacity: 1 - out }}>
      {orders.map((o, i) => {
        const inn = p(f, 4 + i * 5, 20);
        const fly = interpolate(f, [44 + i * 6, 66 + i * 6], [0, 1], { ...clamp, easing: Easing.bezier(0.65, 0, 0.35, 1) });
        const y0 = 610 + i * 128;
        const ty = (BOX_Y + 110 - (y0 + 56)) * fly;
        return (
          <div key={o.t} style={{
            position: "absolute", top: y0, left: 150, width: 780, height: 112, boxSizing: "border-box", padding: "0 30px", borderRadius: 28,
            background: "#0f1914", border: `2px solid ${C.green}55`, direction: "rtl", fontFamily: FONT_AR, color: C.text,
            display: "flex", alignItems: "center", gap: 22,
            opacity: inn * (1 - p(f, 60 + i * 6, 8)),
            transform: `translateY(${ty + (1 - inn) * 40}px) scale(${1 - fly * 0.6})`,
          }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: C.green, display: "grid", placeItems: "center" }}><IconCheck size={32} color="#04130c" /></div>
            <div style={{ flex: 1, fontSize: 36, fontWeight: 600 }}>{o.t} <span style={{ color: C.muted, fontWeight: 400 }}>· {o.s}</span></div>
            <Money n={o.n} style={{ fontSize: 34 }} />
          </div>
        );
      })}
      {/* the send button, under the list */}
      <div style={{ position: "absolute", top: 610 + orders.length * 128 + 20, width: 1080, display: "flex", justifyContent: "center", opacity: btnIn * (1 - btnOut) }}>
        <div style={{
          display: "flex", alignItems: "center", gap: 16, padding: "24px 50px", borderRadius: 26, background: C.green, color: "#04130c",
          direction: "rtl", fontFamily: FONT_AR, fontSize: 42, fontWeight: 700, transform: `scale(${1 - press(f, 40) * 0.06})`,
          boxShadow: `0 20px 60px ${C.green}44`,
        }}>
          <IconTruck size={46} color="#04130c" /> إرسال {orders.length} طلبيات إلى <span style={{ fontFamily: FONT, fontWeight: 800 }}>{courier}</span>
        </div>
      </div>
      {/* the courier receives them and sends back tracking numbers */}
      <div style={{
        position: "absolute", top: BOX_Y, left: 190, width: 700, minHeight: 250, boxSizing: "border-box", padding: "34px 30px", borderRadius: 40,
        background: "#0f1914", border: `2px solid ${p(f, 66, 14) > 0 ? C.green : C.line}`,
        boxShadow: `0 40px 90px rgba(0,0,0,0.5), 0 0 ${p(f, 66, 14) * 70}px ${C.green}33`,
        opacity: boxIn, transform: `translateY(${(1 - boxIn) * 60}px)`, textAlign: "center",
      }}>
        <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 66, color: C.text, letterSpacing: "-0.01em" }}>{courier}</div>
        <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }}>
          {orders.map((o, i) => {
            const k = p(f, 70 + i * 6, 14);
            return (
              <div key={o.track} style={{ display: "flex", alignItems: "center", gap: 12, fontFamily: FONT, fontWeight: 700, fontSize: 34, color: C.green, opacity: k, transform: `translateY(${(1 - k) * 14}px)` }}>
                <IconCheck size={30} color={C.green} /> {o.track}
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Couriers: React.FC<SceneProps> = () => {
  const f = useCurrentFrame();
  const second = f >= ROUND;
  const sw = p(f, ROUND - 6, 12);
  return (
    <AbsoluteFill>
      <Headline lines={["المؤكدين يروحو", <G>بكليك وحدة</G>]} top={190} size={84} />
      {/* which courier this store uses */}
      <div style={{ position: "absolute", top: 470, width: 1080, display: "flex", justifyContent: "center", gap: 20, opacity: p(f, 8, 16) }}>
        {ROUNDS.map((r, i) => {
          const on = i === 0 ? 1 - sw : sw;
          return (
            <div key={r.courier} style={{
              padding: "16px 40px", borderRadius: 99, fontFamily: FONT, fontWeight: 800, fontSize: 42,
              background: `rgba(47,191,133,${on})`, color: on > 0.5 ? "#04130c" : C.muted,
              border: `2px solid ${on > 0.5 ? C.green : C.line}`, transform: `scale(${1 + on * 0.06})`,
            }}>
              {r.courier}
            </div>
          );
        })}
      </div>
      {!second && <SendRound f={f} courier={ROUNDS[0].courier} orders={ROUNDS[0].orders} last={false} />}
      {f >= ROUND - 2 && <SendRound f={f - ROUND} courier={ROUNDS[1].courier} orders={ROUNDS[1].orders} last />}
      <Caption text="ورقم التتبع *يرجعلك وحدو*" at={78} until={ROUND - 10} y={1560} size={60} />
      <Caption text="تخدم بـ ZR_Express؟ *نفس الكليك*" at={ROUND + 10} y={1560} size={60} />
    </AbsoluteFill>
  );
};

// ───────────────────────────── labels + statuses that update themselves

const Barcode: React.FC = () => (
  <div style={{ display: "flex", gap: 4, height: 90, alignItems: "stretch", justifyContent: "center" }}>
    {Array.from({ length: 38 }, (_, i) => (
      <div key={i} style={{ width: [3, 6, 2, 4, 8, 3][(i * 7) % 6], background: "#0b0d0c" }} />
    ))}
  </div>
);

const STATUS = {
  road: { t: "في الطريق", c: "#5b9dff" },
  done: { t: "تم التسليم", c: C.green },
  fail: { t: "فشل التوصيل", c: C.amber },
};

const PARCELS = [
  { t: "#217 · ياسين بن علي", track: "YAL-48291736", end: "done" as const, at: 74 },
  { t: "#221 · سارة مزيان", track: "ZR-5539021", end: "done" as const, at: 92 },
  { t: "#218 · مريم بن علي", track: "YAL-48291742", end: "fail" as const, at: 112 },
];

export const Tracking: React.FC<SceneProps> = () => {
  const f = useCurrentFrame();
  const label = p(f, 6, 24);
  return (
    <AbsoluteFill>
      <Headline lines={["étiquettes جاهزين للطبع", <>والحالة <G>تتبدّل وحدها</G></>]} top={190} size={78} />
      {/* a printed label */}
      <div style={{
        position: "absolute", top: 480, left: 250, width: 580, padding: "26px 34px", boxSizing: "border-box", borderRadius: 22, background: "#f4f6f5",
        color: "#0b0d0c", fontFamily: FONT, boxShadow: "0 40px 90px rgba(0,0,0,0.55)",
        opacity: label, transform: `translateY(${(1 - label) * 80}px) rotate(${(1 - label) * -6 - 2}deg)`,
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontWeight: 800, fontSize: 40 }}>
          <span>Yalidine</span><span style={{ fontSize: 30, fontWeight: 700 }}>#217</span>
        </div>
        <div style={{ marginTop: 16 }}><Barcode /></div>
        <div style={{ marginTop: 12, textAlign: "center", fontWeight: 700, fontSize: 30, letterSpacing: "0.08em" }}>YAL-48291736</div>
      </div>
      {/* parcels and their courier status */}
      {PARCELS.map((o, i) => {
        const inn = p(f, 30 + i * 6, 18);
        const flip = p(f, o.at, 10);
        const end = STATUS[o.end];
        const pillStyle = (c: string) => ({
          position: "absolute" as const, left: 0, top: "50%", padding: "10px 24px", borderRadius: 99, fontSize: 32, fontWeight: 600,
          color: c, background: `${c}1f`, border: `2px solid ${c}66`, whiteSpace: "nowrap" as const, fontFamily: FONT_AR,
        });
        return (
          <Card key={o.track} style={{
            position: "absolute", top: 900 + i * 170, left: 110, width: 860, padding: "26px 34px", display: "flex", alignItems: "center",
            justifyContent: "space-between", opacity: inn, transform: `translateY(${(1 - inn) * 50}px)`,
            border: `2px solid ${flip > 0.5 ? `${end.c}66` : "rgba(255,255,255,0.09)"}`,
          }}>
            <div>
              <div style={{ fontSize: 38, fontWeight: 700 }}>{o.t}</div>
              <div style={{ fontFamily: FONT, fontSize: 28, color: C.muted, marginTop: 6, direction: "ltr", textAlign: "right" }}>{o.track}</div>
            </div>
            <div style={{ position: "relative", width: 260, height: 70 }}>
              <div style={{ ...pillStyle(STATUS.road.c), opacity: 1 - flip, transform: `translateY(${-50 - flip * 60}%)` }}>{STATUS.road.t}</div>
              <div style={{ ...pillStyle(end.c), opacity: flip, transform: `translateY(${-50 + (1 - flip) * 60}%) scale(${1 + press(f, o.at + 6) * 0.08})` }}>{end.t}</div>
            </div>
          </Card>
        );
      })}
      <Caption text="بلا ما تحلّ *موقع شركة التوصيل*" at={128} y={1440} size={56} />
    </AbsoluteFill>
  );
};
