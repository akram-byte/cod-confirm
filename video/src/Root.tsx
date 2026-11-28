import { Composition } from "remotion";
import { Ad, AD_FRAMES } from "./ad/Ad";
import { DEMO, makeVideo } from "./Video";
import { FPS, H, W } from "./theme";

const demo = makeVideo(DEMO, 1, "audio/music-demo.wav");

export const Root: React.FC = () => (
  <>
    <Composition id="Ad30" component={Ad} durationInFrames={AD_FRAMES} fps={FPS} width={W} height={H} />
    <Composition id="Demo60" component={demo.Comp} durationInFrames={demo.total} fps={FPS} width={W} height={H} />
  </>
);
