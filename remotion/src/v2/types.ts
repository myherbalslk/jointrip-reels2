import type { Expression, Look, Pose } from './toon';
import type { TimeOfDay } from './world';

export type LocationId =
  | 'country_road'
  | 'town_street'
  | 'village'
  | 'beach'
  | 'tea_hills'
  | 'mountain_top'
  | 'campfire'
  | 'living_room'
  | 'sea'
  | 'ship_deck';

export type ShotType = 'wide' | 'medium' | 'closeup' | 'extreme_closeup' | 'low' | 'high' | 'aerial' | 'over_shoulder' | 'pov_drive' | 'two_shot';
export type Move = 'static' | 'push_in' | 'pull_out' | 'pan_left' | 'pan_right' | 'orbit' | 'crane_down' | 'rise' | 'whip' | 'dolly_zoom' | 'follow';
export type Fx = 'impact' | 'flash' | 'exclaim' | 'question' | 'anger' | 'sweat' | 'sparkle' | 'hearts' | 'zzz' | 'speed_lines' | 'rain' | 'dust' | 'money' | 'idea';

export interface CastMember {
  name: string;
  look: Look;
  voice?: 'male' | 'female' | 'old_male' | 'old_female' | 'kid';
}

export interface BeatActor {
  id: string;
  x: number; // -4 .. 4 metres along the stage
  z?: number; // -3 .. 3 (negative = further away)
  pose?: Pose;
  expr?: Expression;
  face?: 'left' | 'right' | 'camera';
  to_x?: number; // walk/run to this x during the beat
  scale?: number;
}

export interface BeatProp {
  model: string; // key of MODELS
  x: number;
  z?: number;
  ry?: number; // degrees
  motion?: 'none' | 'drive_left' | 'drive_right' | 'crash' | 'fall' | 'bounce' | 'spin';
  tint?: string;
}

export interface Line {
  speaker: string; // 'narrator' or a cast id
  text: string; // what the voice says
  caption?: string; // optional custom on-screen caption for this line (instead of the spoken words)
  mood?: string;
}

export interface Beat {
  arc: 'hook' | 'rising' | 'conflict' | 'comeback' | 'payoff';
  location: LocationId;
  time?: TimeOfDay;
  lines: Line[];
  actors: BeatActor[];
  props?: BeatProp[];
  camera?: { shot?: ShotType; target?: string; move?: Move; dutch?: boolean };
  fx?: Fx[];
  fx_target?: string;
  text_overlay?: string; // big text on top of the screen during this scene (e.g. "POV: ...")
  sfx?: string[];
}

export interface StoryV2 {
  version: 2;
  date: string;
  title_si: string;
  title_en?: string;
  topic?: string;
  format?: string;
  hook_type?: string;
  description?: string;
  hashtags?: string[];
  cast: Record<string, CastMember>;
  beats: Beat[];
  captions?: 'word' | 'line' | 'off'; // caption style (default word = one word at a time)
}

export interface Word {
  text: string;
  start: number;
  end: number;
}

export interface TimedLineV2 {
  beat: number;
  line: number;
  speaker: string;
  text: string;
  start: number;
  end: number;
  words: Word[];
  caption?: string;
}

export interface TimelineV2 {
  audio: string;
  music?: string | null;
  sfx?: { file: string; at: number; volume?: number }[];
  duration: number;
  beats: { index: number; start: number; end: number }[];
  lines: TimedLineV2[];
}

export interface ReelV2Props {
  story: StoryV2;
  timeline: TimelineV2;
  watermark?: string;
  [key: string]: unknown;
}
