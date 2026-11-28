import { AbsoluteFill, Audio, Img, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { Background } from "./components/Background";
import { C, FONT } from "./theme";
import { layout, type SceneDef } from "./timeline";
import voice from "./voice.json";
import * as S from "./scenes/scenes";
import { Couriers, Tracking } from "./scenes/couriers";
import * as Ad from "./ad/Ad";

type Entry = SceneDef & { C: React.FC<S.SceneProps>; noMark?: boolean };

const OVERLAP = 8;

/** Fades a scene in over the previous one. */
const FadeIn: React.FC<{ children: React.ReactNode; dur: number; first: boolean; last: boolean }> = ({ children, dur, first, last }) => {
  const f = useCurrentFrame();
  const o = first ? 1 : interpolate(f, [0, OVERLAP], [0, 1], { extrapolateRight: "clamp" });
  const out = last ? 1 : interpolate(f, [dur - OVERLAP, dur], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: Math.min(o, out) }}>{children}</AbsoluteFill>;
};

/** Small logo in the corner while the app is on screen. */
const Watermark: React.FC = () => (
  <div style={{ position: "absolute", top: 54, left: 54, display: "flex", alignItems: "center", gap: 14, opacity: 0.85 }}>
    <Img src={staticFile("brand/confirmi-icon.svg")} style={{ width: 54, height: 54 }} />
    <span style={{ fontFamily: FONT, fontWeight: 700, fontSize: 34, color: C.text }}>Confirmi</span>
  </div>
);

const MUSIC = (voice as Record<string, { file: string }>)._music;

/** music: a track in public/ played under the whole video (the demo has no voice). */
export const makeVideo = (entries: Entry[], rate = 1, music?: string) => {
  const { timed, total } = layout(entries, OVERLAP, rate);
  const Comp: React.FC = () => (
    <AbsoluteFill style={{ background: C.bg }}>
      <Background />
      {timed.map((t, i) => {
        const E = entries[i].C;
        const isLast = i === timed.length - 1;
        return (
          <Sequence key={t.id} from={t.from} durationInFrames={t.dur} name={t.id}>
            <FadeIn dur={t.dur} first={i === 0} last={isLast}>
              <E dur={t.dur} />
              {i > 0 && !isLast && !entries[i].noMark && <Watermark />}
            </FadeIn>
            {t.audio && <Audio src={staticFile(t.audio)} playbackRate={t.rate} />}
          </Sequence>
        );
      })}
      {music && (
        <Audio
          src={staticFile(music)}
          volume={(f) => interpolate(f, [0, 10, total - 45, total], [0, 0.85, 0.85, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
        />
      )}
      {!music && MUSIC && (
        <Audio
          src={staticFile(MUSIC.file)}
          loop
          volume={(f) => interpolate(f, [0, 15, total - 30, total], [0, 0.1, 0.1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
        />
      )}
    </AbsoluteFill>
  );
  return { Comp, total };
};

/**
 * The demo sent to sellers in DMs: no voice, one music bed (public/audio/music-demo.wav, made by
 * `python capture/music.py demo`). Scene lengths are fixed here.
 * If you change them, update DEMO in capture/music.py too (beat drop on "brand", calm ending on "offer").
 */
export const DEMO: Entry[] = [
  { id: "pain", voice: "-", fallback: 5, C: S.Pain },
  { id: "loss", voice: "-", fallback: 5, C: () => <Ad.Hook /> },
  { id: "brand", voice: "-", fallback: 4, noMark: true, C: () => <Ad.Brand /> },
  { id: "today", voice: "-", fallback: 6, C: S.TodayTour },
  { id: "form", voice: "-", fallback: 6.5, C: S.OrderForm },
  { id: "fake", voice: "-", fallback: 6.5, C: (p) => <S.Fake {...p} caption="تعمّرت في *4* ثواني|ومن ^نفس^ التيليفون" /> },
  { id: "risky", voice: "-", fallback: 5.5, C: (p) => <S.Risky {...p} caption="رجّع طرد من قبل|تعرفها *قبل ما تبعث*" /> },
  { id: "speed", voice: "-", fallback: 6, C: S.Speed },
  { id: "delivery", voice: "-", fallback: 6, C: S.Delivery },
  { id: "couriers", voice: "-", fallback: 7.6, C: Couriers },
  { id: "tracking", voice: "-", fallback: 6.6, C: Tracking },
  { id: "rescue", voice: "-", fallback: 6, C: S.Rescue },
  { id: "profit", voice: "-", fallback: 5, C: () => <Ad.Profit /> },
  { id: "offer", voice: "-", fallback: 6, C: S.Offer },
];
