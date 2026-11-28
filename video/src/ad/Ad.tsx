import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Audio, Easing, getStaticFiles, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { linearTiming, TransitionSeries, type TransitionPresentation, type TransitionPresentationComponentProps } from "@remotion/transitions";
import { C, FONT, FONT_AR } from "../theme";
import { IconAlert, IconCheck, IconMessage, IconPackage, IconPhone, IconReturn, IconSmartphone, IconTruck, IconZap } from "../components/Icons";

/**
 * The 30 s ad. No voice, no sound effects: one music track, short Arabic titles, the app's own cards rebuilt
 * large so they read on a phone, and soft blur-push transitions between scenes.
 * Scene starts fall on the music's beats (120 BPM: 15 frames a beat, see capture/music.py).
 */

// ───────────────────────────── timing

const SCENES = { hook: 135, brand: 105, confirm: 165, protect: 165, delivery: 165, profit: 135, offer: 150 };
const TRANSITION = 15;
export const AD_FRAMES = Object.values(SCENES).reduce((a, b) => a + b, 0) - TRANSITION * (Object.keys(SCENES).length - 1);

export const ease = Easing.bezier(0.16, 1, 0.3, 1); // fast start, long soft landing
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
/** 0 → 1 between `start` and `start + dur`, eased. */
export const p = (f: number, start: number, dur = 20) => interpolate(f, [start, start + dur], [0, 1], { ...clamp, easing: ease });
/** 0 → 1 → 0: a short press. */
export const press = (f: number, at: number) => interpolate(f, [at - 3, at + 1, at + 9], [0, 1, 0], clamp);
export const fmt = (n: number) => new Intl.NumberFormat("en-US").format(Math.round(n));

// ───────────────────────────── transition: soft push with blur

type NoProps = Record<string, never>;
const BlurPush: React.FC<TransitionPresentationComponentProps<NoProps>> = ({ children, presentationDirection, presentationProgress: t }) => {
  const enter = presentationDirection === "entering";
  const y = enter ? (1 - t) * 110 : -t * 110;
  const blur = enter ? (1 - t) * 16 : t * 16;
  const scale = enter ? 1.05 - 0.05 * t : 1 - 0.05 * t;
  return (
    <AbsoluteFill style={{ opacity: enter ? t : 1 - t, transform: `translateY(${y}px) scale(${scale})`, filter: `blur(${blur}px)` }}>
      {children}
    </AbsoluteFill>
  );
};
const blurPush = (): TransitionPresentation<NoProps> => ({ component: BlurPush, props: {} });
const timing = linearTiming({ durationInFrames: TRANSITION, easing: Easing.bezier(0.65, 0, 0.35, 1) });

// ───────────────────────────── shared pieces

export const G: React.FC<{ children: ReactNode }> = ({ children }) => <span style={{ color: C.green }}>{children}</span>;
export const R: React.FC<{ children: ReactNode }> = ({ children }) => <span style={{ color: C.red }}>{children}</span>;
export const A: React.FC<{ children: ReactNode }> = ({ children }) => <span style={{ color: C.amber }}>{children}</span>;

/** An amount the way the app shows it: number on the left, د.ج on the right. */
export const Money: React.FC<{ n: number; sign?: "−" | "+"; style?: CSSProperties }> = ({ n, sign, style }) => (
  <span style={{ direction: "ltr", unicodeBidi: "isolate", fontFamily: FONT, fontWeight: 800, whiteSpace: "nowrap", ...style }}>
    {sign}{fmt(n)} <span style={{ fontFamily: FONT_AR, fontWeight: 700 }}>د.ج</span>
  </span>
);

/** Title lines rising out of a mask, one after the other. */
export const Headline: React.FC<{ lines: ReactNode[]; at?: number; top?: number; size?: number }> = ({ lines, at = 3, top = 250, size = 86 }) => {
  const f = useCurrentFrame();
  return (
    <div style={{ position: "absolute", top, width: 1080, textAlign: "center", direction: "rtl", fontFamily: FONT_AR, fontWeight: 700, fontSize: size, lineHeight: 1.3, color: C.text }}>
      {lines.map((line, i) => {
        const k = p(f, at + i * 6, 24);
        return (
          <div key={i} style={{ overflow: "hidden", padding: "0.14em 0", margin: "-0.14em 0" }}>
            <div style={{ transform: `translateY(${(1 - k) * 110}%)`, opacity: k }}>{line}</div>
          </div>
        );
      })}
    </div>
  );
};

export const Pill: React.FC<{ color: string; children: ReactNode; style?: CSSProperties }> = ({ color, children, style }) => (
  <span style={{
    display: "inline-flex", alignItems: "center", gap: 10, padding: "10px 22px", borderRadius: 99, fontSize: 30, fontWeight: 600,
    color, background: `${color}1f`, border: `2px solid ${color}55`, whiteSpace: "nowrap", ...style,
  }}>
    {children}
  </span>
);

export const Card: React.FC<{ children: ReactNode; style?: CSSProperties }> = ({ children, style }) => (
  <div style={{
    background: "#0f1914", border: "2px solid rgba(255,255,255,0.09)", borderRadius: 40, padding: "32px 36px",
    boxShadow: "0 50px 100px rgba(0,0,0,0.55)", direction: "rtl", fontFamily: FONT_AR, color: C.text, boxSizing: "border-box", ...style,
  }}>
    {children}
  </div>
);

/** An order card, drawn like the app's confirmation card. */
const OrderCard: React.FC<{ title: string; sub: string; total: number; status?: ReactNode; children?: ReactNode; style?: CSSProperties }> = ({
  title, sub, total, status, children, style,
}) => (
  <Card style={style}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20 }}>
      <div style={{ fontSize: 42, fontWeight: 700 }}>{title}</div>
      <div style={{ position: "relative", minWidth: 150, display: "flex", justifyContent: "flex-end" }}>{status}</div>
    </div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 14 }}>
      <div style={{ fontSize: 30, color: C.muted }}>{sub}</div>
      <Money n={total} style={{ fontSize: 40 }} />
    </div>
    {children}
  </Card>
);

const SHOT_W = 1170;
const SHOT_H = 2532;

/** A phone in light 3D, showing real app screenshots that cross-fade. No zooming inside the screen. */
const Phone3D: React.FC<{
  screens: { src: string; from: number }[]; x: number; y: number; width?: number; rotY?: number; rotX?: number; at?: number; style?: CSSProperties;
}> = ({ screens, x, y, width = 470, rotY = -16, rotX = 5, at = 0, style }) => {
  const f = useCurrentFrame();
  const k = p(f, at, 32);
  const bezel = 14;
  const sw = width - bezel * 2;
  const sh = (sw * SHOT_H) / SHOT_W;
  const h = sh + bezel * 2;
  const drift = Math.sin(f / 50) * 2.5;
  return (
    <div style={{
      position: "absolute", left: x - width / 2, top: y - h / 2, width, height: h, boxSizing: "border-box", padding: bezel, borderRadius: 72,
      transform: `perspective(2400px) translateY(${(1 - k) * 240}px) rotateY(${rotY + drift}deg) rotateX(${rotX}deg)`,
      opacity: k, background: "linear-gradient(150deg, #2b3530, #0c110e 45%, #1a211d)",
      boxShadow: "0 90px 150px rgba(0,0,0,0.7), 0 0 0 2px rgba(255,255,255,0.08)", ...style,
    }}>
      <div style={{ position: "relative", width: sw, height: sh, borderRadius: 58, overflow: "hidden", background: "#0b0d0c" }}>
        {screens.map((s, i) => (
          <Img key={i} src={staticFile(`shots/${s.src}.png`)} style={{
            position: "absolute", left: 0, top: 0, width: sw,
            opacity: i === 0 ? 1 : interpolate(f, [s.from, s.from + 14], [0, 1], { ...clamp, easing: ease }),
          }} />
        ))}
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(125deg, rgba(255,255,255,0.08), transparent 30%, transparent 70%, rgba(255,255,255,0.03))" }} />
      </div>
    </div>
  );
};

export const Glow: React.FC<{ x: number; y: number; size: number; color: string; strength?: number }> = ({ x, y, size, color, strength = 0.35 }) => (
  <div style={{
    position: "absolute", left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: "50%",
    background: `radial-gradient(circle, ${color}, transparent 65%)`, opacity: strength,
  }} />
);

// ───────────────────────────── 1. hook: what returns cost

export const Hook: React.FC = () => {
  const f = useCurrentFrame();
  const count = interpolate(f, [46, 104], [0, 150000], { ...clamp, easing: Easing.bezier(0.3, 0, 0.2, 1) });
  return (
    <AbsoluteFill>
      <Glow x={540} y={1260} size={1300} color={C.red} strength={0.22 * p(f, 40, 40)} />
      <Headline lines={["كل طرد يرجع لك", <>يخسّرك <R>التوصيل والإشهار</R></>]} top={230} size={84} />
      <div style={{ position: "absolute", top: 560, left: 165, width: 750, display: "grid", gridTemplateColumns: "repeat(5, 1fr)", rowGap: 26 }}>
        {Array.from({ length: 20 }, (_, i) => {
          const show = p(f, 14 + i * 1.4, 16);
          const lost = p(f, 46 + i * 2.6, 12);
          return (
            <div key={i} style={{ display: "grid", placeItems: "center", opacity: show, transform: `scale(${0.7 + 0.3 * show})` }}>
              <div style={{
                position: "relative", width: 118, height: 118, borderRadius: 30, display: "grid", placeItems: "center",
                background: lost > 0.5 ? `${C.red}1c` : C.card, border: `2px solid ${lost > 0.5 ? `${C.red}66` : C.line}`,
              }}>
                <div style={{ position: "absolute", opacity: 1 - lost }}><IconPackage size={60} color={C.muted} /></div>
                <div style={{ position: "absolute", opacity: lost, transform: `rotate(${(1 - lost) * -40}deg)` }}><IconReturn size={58} color={C.red} /></div>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", top: 1190, width: 1080, textAlign: "center", direction: "rtl", fontFamily: FONT_AR, opacity: p(f, 44, 16) }}>
        <Money n={count} sign="−" style={{ fontSize: 150, color: C.red, letterSpacing: "-0.02em" }} />
        <div style={{ fontSize: 54, fontWeight: 600, color: C.text, marginTop: 8 }}>تخسرها كل شهر</div>
        <div style={{ fontSize: 30, color: C.muted, marginTop: 26, opacity: p(f, 80, 20) }}>
          مثال: 20 طلبية في اليوم، ربعها يرجع، 1,000 د.ج خسارة لكل طرد
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ───────────────────────────── 2. brand

export const Brand: React.FC = () => {
  const f = useCurrentFrame();
  const icon = p(f, 2, 28);
  const word = p(f, 12, 30);
  const lines = ["يؤكّد الطلبيات", "يكشف المزيفة"];
  return (
    <AbsoluteFill>
      <Glow x={540} y={760} size={1100} color={C.green} strength={0.3 * icon} />
      <div style={{ position: "absolute", top: 560, width: 1080, display: "flex", justifyContent: "center", opacity: icon, transform: `scale(${0.85 + 0.15 * icon})` }}>
        <Img src={staticFile("brand/confirmi-icon.svg")} style={{ width: 190, height: 190 }} />
      </div>
      <div style={{ position: "absolute", top: 820, width: 1080, display: "flex", justifyContent: "center", clipPath: `inset(0 ${(1 - word) * 100}% 0 0)` }}>
        <Img src={staticFile("brand/confirmi-wordmark-dark.svg")} style={{ height: 130 }} />
      </div>
      <div style={{ position: "absolute", top: 1060, width: 1080, textAlign: "center", direction: "rtl", fontFamily: FONT_AR, fontSize: 64, fontWeight: 700, lineHeight: 1.4 }}>
        {[...lines, null].map((t, i) => {
          const k = p(f, 30 + i * 9, 22);
          return (
            <div key={i} style={{ opacity: k, transform: `translateY(${(1 - k) * 30}px)`, color: t ? C.text : C.green }}>
              {t ?? "ويحمي ربحك"}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ───────────────────────────── 3. confirm in one tap

const ConfirmButtons: React.FC<{ f: number; pressAt?: number }> = ({ f, pressAt }) => {
  const b = pressAt ? press(f, pressAt) : 0;
  const done = pressAt ? p(f, pressAt, 10) : 0;
  return (
    <div style={{ display: "flex", gap: 18, marginTop: 28 }}>
      <div style={{
        flex: 1, height: 96, borderRadius: 24, background: C.green, color: "#04130c", display: "flex", alignItems: "center", justifyContent: "center", gap: 12,
        fontSize: 38, fontWeight: 700, transform: `scale(${1 - b * 0.05})`, boxShadow: `0 0 ${done * 50}px ${C.green}88`,
      }}>
        <IconCheck size={40} color="#04130c" /> تأكيد
      </div>
      <div style={{
        flex: 1, height: 96, borderRadius: 24, border: `2px solid ${C.line}`, display: "flex", alignItems: "center", justifyContent: "center", gap: 12,
        fontSize: 36, fontWeight: 600, color: C.text,
      }}>
        <IconPhone size={36} color={C.green} /> اتصال
      </div>
    </div>
  );
};

const Confirm: React.FC = () => {
  const f = useCurrentFrame();
  const in1 = p(f, 16, 24);
  const out1 = p(f, 100, 18);
  const in2 = p(f, 108, 24);
  const ok = p(f, 70, 10);
  const status = (
    <>
      <Pill color="#5b9dff" style={{ position: "absolute", opacity: 1 - ok }}>جديدة</Pill>
      <Pill color={C.green} style={{ opacity: ok }}><IconCheck size={30} color={C.green} /> مؤكدة</Pill>
    </>
  );
  const confirmed = f < 72 ? 17 : 18;
  return (
    <AbsoluteFill>
      <Headline lines={["أكّد كل طلبية", <G>بضغطة واحدة</G>]} />
      <Phone3D screens={[{ src: "confirm-normal", from: 0 }, { src: "confirm-next", from: 104 }]} x={760} y={1190} width={520} rotY={-20} at={4} />
      <OrderCard
        title="#178 · أنيس شريف" sub="وهران · حقيبة ظهر ×2" total={7650} status={status}
        style={{ position: "absolute", top: 900, left: 50, width: 660, opacity: in1 * (1 - out1), transform: `translateX(${(1 - in1) * -140}px) translateY(${-out1 * 90}px) scale(${1 - out1 * 0.05})` }}
      >
        <ConfirmButtons f={f} pressAt={64} />
      </OrderCard>
      <OrderCard
        title="#179 · بلال بوزيد" sub="الوادي · مكنسة سيارة ×1" total={3800} status={<Pill color="#5b9dff">جديدة</Pill>}
        style={{ position: "absolute", top: 900, left: 50, width: 660, opacity: in2, transform: `translateY(${(1 - in2) * 120}px)` }}
      >
        <ConfirmButtons f={f} />
      </OrderCard>
      <div style={{ position: "absolute", top: 1440, left: 50, width: 660, display: "flex", justifyContent: "center", opacity: p(f, 30, 20) }}>
        <Pill color={C.green} style={{ fontSize: 38, padding: "16px 34px", direction: "rtl", fontFamily: FONT_AR }}>
          مؤكدة اليوم: <span style={{ fontFamily: FONT, fontWeight: 800, display: "inline-block", transform: `translateY(${f >= 72 ? (1 - p(f, 72, 12)) * 20 : 0}px)` }}>{confirmed}</span>
        </Pill>
      </div>
    </AbsoluteFill>
  );
};

// ───────────────────────────── 4. fake orders and risky customers

const Protect: React.FC = () => {
  const f = useCurrentFrame();
  const inA = p(f, 10, 24);
  const stamp = p(f, 52, 14);
  const inB = p(f, 74, 24);
  return (
    <AbsoluteFill>
      <Phone3D screens={[{ src: "confirm-fake", from: 0 }]} x={540} y={1180} width={520} rotY={0} rotX={10} at={0} style={{ filter: "blur(7px)", opacity: 0.28 }} />
      <Headline lines={["يكشف الطلبيات المزيفة", <>والزبائن الذين <A>يرجّعون</A></>]} size={78} />
      <div style={{ position: "absolute", top: 660, left: 90, width: 900, opacity: inA, transform: `translateY(${(1 - inA) * 80}px)` }}>
        <OrderCard title="#208 · وليد بلقاسم" sub="باتنة · مفرمة كهربائية ×2" total={7700} style={{ width: 900, opacity: 1 - stamp * 0.45 }}>
          <div style={{ display: "flex", gap: 14, marginTop: 24 }}>
            {[
              { at: 22, icon: <IconZap size={30} color={C.amber} />, t: "مُلئت في 4 ثوانٍ" },
              { at: 30, icon: <IconSmartphone size={30} color={C.amber} />, t: "نفس الجهاز لطلبيتين" },
            ].map((tag) => (
              <Pill key={tag.t} color={C.amber} style={{ opacity: p(f, tag.at, 14), transform: `translateY(${(1 - p(f, tag.at, 14)) * 16}px)` }}>
                {tag.icon} {tag.t}
              </Pill>
            ))}
          </div>
        </OrderCard>
        <div style={{
          position: "absolute", top: 34, left: 40, padding: "6px 34px", borderRadius: 20, border: `6px solid ${C.red}`, color: C.red,
          fontFamily: FONT_AR, fontSize: 70, fontWeight: 700, background: "rgba(15,25,20,0.85)",
          opacity: stamp, transform: `rotate(-9deg) scale(${1.35 - 0.35 * stamp})`,
        }}>
          مزيفة
        </div>
      </div>
      <div style={{ position: "absolute", top: 1140, left: 90, width: 900, opacity: inB, transform: `translateY(${(1 - inB) * 80}px)` }}>
        <OrderCard title="#175 · رياض حمادي" sub="الجزائر · زيت الأرغان ×1" total={2200} style={{ width: 900 }}>
          <div style={{ display: "flex", gap: 14, marginTop: 24, flexWrap: "wrap" }}>
            <Pill color={C.red} style={{ opacity: p(f, 90, 14) }}><IconAlert size={30} color={C.red} /> أرجع طرداً من قبل</Pill>
            <Pill color={C.green} style={{ opacity: p(f, 104, 14) }}><IconPhone size={28} color={C.green} /> اتصل وتأكد قبل الإرسال</Pill>
          </div>
        </OrderCard>
      </div>
    </AbsoluteFill>
  );
};

// ───────────────────────────── 5. send to Yalidine and ZR Express

const ORDERS = [
  { t: "#217 · ياسين بن علي", s: "وهران", n: 2200, to: "yal" },
  { t: "#218 · مريم بن علي", s: "سطيف", n: 3900, to: "yal" },
  { t: "#178 · أنيس شريف", s: "وهران", n: 7650, to: "zr" },
] as const;
const TILE = { yal: { x: 770, tracks: ["YAL-48291736", "YAL-48291742"] }, zr: { x: 310, tracks: ["ZR-5539021"] } } as const;

const Delivery: React.FC = () => {
  const f = useCurrentFrame();
  const btnOut = p(f, 52, 12);
  const lift = p(f, 100, 26) * 300;
  return (
    <AbsoluteFill>
      <Headline lines={["أرسل طلبياتك بضغطة", <>إلى <G>Yalidine</G> و <G>ZR Express</G></>]} size={80} />
      {ORDERS.map((o, i) => {
        const inn = p(f, 10 + i * 5, 20);
        const fly = interpolate(f, [56 + i * 6, 80 + i * 6], [0, 1], { ...clamp, easing: Easing.bezier(0.65, 0, 0.35, 1) });
        const y0 = 600 + i * 132;
        const tx = (TILE[o.to].x - 540) * fly;
        const ty = (1330 - (y0 + 55)) * fly;
        return (
          <div key={o.t} style={{
            position: "absolute", top: y0, left: 150, width: 780, height: 112, boxSizing: "border-box", padding: "0 30px", borderRadius: 28,
            background: "#0f1914", border: `2px solid ${C.green}55`, direction: "rtl", fontFamily: FONT_AR, color: C.text,
            display: "flex", alignItems: "center", gap: 22,
            opacity: inn * (1 - p(f, 74 + i * 6, 8)),
            transform: `translate(${tx}px, ${ty + (1 - inn) * 40}px) scale(${1 - fly * 0.7})`,
          }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: C.green, display: "grid", placeItems: "center" }}><IconCheck size={32} color="#04130c" /></div>
            <div style={{ flex: 1, fontSize: 36, fontWeight: 600 }}>{o.t} <span style={{ color: C.muted, fontWeight: 400 }}>· {o.s}</span></div>
            <Money n={o.n} style={{ fontSize: 34 }} />
          </div>
        );
      })}
      <div style={{ position: "absolute", top: 1010, width: 1080, display: "flex", justifyContent: "center", opacity: p(f, 28, 14) * (1 - btnOut) }}>
        <div style={{
          display: "flex", alignItems: "center", gap: 16, padding: "26px 56px", borderRadius: 26, background: C.green, color: "#04130c",
          direction: "rtl", fontFamily: FONT_AR, fontSize: 44, fontWeight: 700, transform: `scale(${1 - press(f, 46) * 0.06})`,
          boxShadow: `0 20px 60px ${C.green}44`,
        }}>
          <IconTruck size={48} color="#04130c" /> إرسال 3 طلبيات
        </div>
      </div>
      {(["yal", "zr"] as const).map((key) => {
        const tile = TILE[key];
        const inn = p(f, 34, 22);
        const got = p(f, key === "yal" ? 82 : 94, 14);
        return (
          <div key={key} style={{
            position: "absolute", top: 1200 - lift, left: tile.x - 220, width: 440, minHeight: 270, boxSizing: "border-box", padding: "34px 30px", borderRadius: 40,
            background: "#0f1914", border: `2px solid ${got > 0 ? `${C.green}${Math.round(40 + got * 80).toString(16)}` : C.line}`,
            boxShadow: `0 40px 90px rgba(0,0,0,0.5), 0 0 ${got * 60}px ${C.green}33`,
            opacity: inn, transform: `translateY(${(1 - inn) * 60}px)`, textAlign: "center",
          }}>
            <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: 58, color: C.text, letterSpacing: "-0.01em" }}>{key === "yal" ? "Yalidine" : "ZR Express"}</div>
            <div style={{ marginTop: 18, display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }}>
              {tile.tracks.map((t, i) => {
                const k = p(f, (key === "yal" ? 88 : 100) + i * 6, 14);
                return (
                  <div key={t} style={{ display: "flex", alignItems: "center", gap: 10, fontFamily: FONT, fontWeight: 700, fontSize: 30, color: C.green, opacity: k, transform: `translateY(${(1 - k) * 14}px)` }}>
                    <IconCheck size={28} color={C.green} /> {t}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <div style={{ position: "absolute", top: 1530 - lift, width: 1080, textAlign: "center", direction: "rtl", fontFamily: FONT_AR, fontSize: 46, fontWeight: 600, color: C.text, opacity: p(f, 112, 18) }}>
        ورقم التتبع <G>يرجع وحده</G>
      </div>
    </AbsoluteFill>
  );
};

// ───────────────────────────── 6. real profit

const LEDGER = [
  { at: 12, label: "المبيعات", n: 160000, sign: "+" as const },
  { at: 26, label: "الإشهار", n: 52000, sign: "−" as const },
  { at: 36, label: "التوصيل", n: 36250, sign: "−" as const },
  { at: 46, label: "الطرود الراجعة", n: 15600, sign: "−" as const },
];

export const Profit: React.FC = () => {
  const f = useCurrentFrame();
  const left = LEDGER.reduce((sum, r) => sum + (r.sign === "+" ? r.n : -r.n) * p(f, r.at, 16), 0);
  const final = p(f, 62, 20);
  return (
    <AbsoluteFill>
      <Headline lines={["واعرف ربحك الحقيقي", <span style={{ fontSize: 56, color: C.muted, fontWeight: 600 }}>بعد كل المصاريف</span>]} />
      <Card style={{ position: "absolute", top: 600, left: 110, width: 860, padding: "20px 44px", opacity: p(f, 6, 18) }}>
        {LEDGER.map((r) => {
          const k = p(f, r.at, 16);
          return (
            <div key={r.label} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center", padding: "26px 0", borderBottom: `2px solid ${C.line}`,
              opacity: k, transform: `translateX(${(1 - k) * 40}px)`,
            }}>
              <span style={{ fontSize: 42, fontWeight: 600 }}>{r.label}</span>
              <Money n={r.n} sign={r.sign} style={{ fontSize: 44, color: r.sign === "+" ? C.text : C.red }} />
            </div>
          );
        })}
        <div style={{ padding: "34px 0 22px", textAlign: "center" }}>
          <div style={{ fontSize: 40, fontWeight: 600, color: C.muted }}>الربح الحقيقي هذا الشهر</div>
          <Money n={Math.max(0, left)} style={{ fontSize: 118, color: C.green, display: "inline-block", marginTop: 6, transform: `scale(${1 + final * 0.04})`, textShadow: `0 0 ${final * 60}px ${C.green}55` }} />
        </div>
      </Card>
    </AbsoluteFill>
  );
};

// ───────────────────────────── 7. offer

const Offer: React.FC = () => {
  const f = useCurrentFrame();
  const rise = (d: number): CSSProperties => ({ opacity: p(f, d, 22), transform: `translateY(${(1 - p(f, d, 22)) * 36}px)` });
  const shine = ((f - 50) % 70) / 70;
  return (
    <AbsoluteFill style={{ direction: "rtl", fontFamily: FONT_AR, alignItems: "center" }}>
      <Glow x={540} y={820} size={1200} color={C.green} strength={0.28} />
      <div style={{ position: "absolute", top: 330, direction: "ltr", display: "flex", alignItems: "center", gap: 24, ...rise(4) }}>
        <Img src={staticFile("brand/confirmi-icon.svg")} style={{ width: 110, height: 110 }} />
        <Img src={staticFile("brand/confirmi-wordmark-dark.svg")} style={{ height: 92 }} />
      </div>
      <div style={{ position: "absolute", top: 590, width: 1080, textAlign: "center", ...rise(12) }}>
        <div style={{ fontSize: 64, fontWeight: 600, color: C.muted, marginBottom: 10 }}>جرّبه</div>
        <div style={{ fontSize: 150, fontWeight: 700, color: C.text, lineHeight: 1.15 }}>
          14 يوماً <G>مجاناً</G>
        </div>
      </div>
      <div style={{ position: "absolute", top: 990, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 22, ...rise(26) }}>
        {["نركّبه لك بأنفسنا", "لم تنقص المرتجعات؟ لا تدفع شيئاً"].map((t) => (
          <div key={t} style={{ direction: "rtl", display: "flex", alignItems: "center", gap: 16, fontSize: 48, fontWeight: 600, color: C.text }}>
            <IconCheck size={46} color={C.green} /> {t}
          </div>
        ))}
      </div>
      <div style={{
        position: "absolute", top: 1270, direction: "rtl", display: "flex", alignItems: "center", gap: 22, padding: "34px 66px", borderRadius: 99,
        background: C.green, color: "#04130c", fontSize: 56, fontWeight: 700, overflow: "hidden", boxShadow: `0 30px 80px ${C.green}44`, ...rise(40),
      }}>
        <div style={{
          position: "absolute", top: 0, bottom: 0, width: 140, left: `${-20 + shine * 140}%`, opacity: f > 50 ? 0.45 : 0,
          background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.9), transparent)", transform: "skewX(-20deg)",
        }} />
        <IconMessage size={56} color="#04130c" /> راسلنا: «أريد التجربة»
      </div>
      <div style={{ position: "absolute", top: 1490, fontSize: 38, color: C.muted, ...rise(52) }}>
        للبيع بالدفع عند الاستلام في الجزائر
      </div>
    </AbsoluteFill>
  );
};

// ───────────────────────────── backdrop and music

const Backdrop: React.FC = () => {
  const f = useCurrentFrame();
  const a = Math.sin(f / 90) * 140;
  const b = Math.cos(f / 120) * 110;
  return (
    <AbsoluteFill style={{ background: C.bg, overflow: "hidden" }}>
      <Glow x={300 + a} y={500 + b} size={1500} color={C.greenDeep} strength={0.45} />
      <Glow x={850 - b} y={1550 + a} size={1300} color={C.greenDeep} strength={0.3} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(0,0,0,0.65))" }} />
    </AbsoluteFill>
  );
};

/** Your own track at public/audio/track.mp3 wins over the generated one. */
const music = getStaticFiles().some((s) => s.name === "audio/track.mp3") ? "audio/track.mp3" : "audio/music.wav";

export const Ad: React.FC = () => {
  const scenes: [keyof typeof SCENES, React.FC][] = [
    ["hook", Hook], ["brand", Brand], ["confirm", Confirm], ["protect", Protect], ["delivery", Delivery], ["profit", Profit], ["offer", Offer],
  ];
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Backdrop />
      <TransitionSeries>
        {scenes.flatMap(([id, Scene], i) => [
          ...(i > 0 ? [<TransitionSeries.Transition key={`t-${id}`} presentation={blurPush()} timing={timing} />] : []),
          <TransitionSeries.Sequence key={id} durationInFrames={SCENES[id]} name={id}>
            <Scene />
          </TransitionSeries.Sequence>,
        ])}
      </TransitionSeries>
      <Audio src={staticFile(music)} volume={(fr) => interpolate(fr, [0, 8, AD_FRAMES - 40, AD_FRAMES], [0, 0.9, 0.9, 0], clamp)} />
    </AbsoluteFill>
  );
};
