// Shared types between the pipeline (Python) and the renderer.
// story.json is written by Claude; timeline.json is written by pipeline/tts.py.

export type CharacterId = 'kasun' | 'nethmi' | 'saman' | 'dilini' | 'ravi' | 'narrator';
export type SetId =
  | 'road_van'
  | 'mountain_view'
  | 'beach'
  | 'train_bridge'
  | 'city_bus_stop'
  | 'campfire_night'
  | 'waterfall'
  | 'phone_app';
export type Action =
  | 'idle'
  | 'talk'
  | 'wave'
  | 'jump'
  | 'laugh'
  | 'shock'
  | 'dance'
  | 'walk'
  | 'selfie'
  | 'facepalm'
  | 'sleep'
  | 'run';
export type Camera = 'auto' | 'wide' | 'closeup' | 'orbit' | 'dolly_in' | 'low_angle';
export type TimeOfDay = 'day' | 'sunset' | 'night';

export interface Actor {
  id: CharacterId;
  action?: Action;
  pos?: 'left' | 'center' | 'right' | 'far_left' | 'far_right';
}

export interface Line {
  speaker: CharacterId;
  text: string; // Sinhala text spoken + shown as caption
  caption?: string; // optional shorter caption override
}

export interface Scene {
  set: SetId;
  time_of_day?: TimeOfDay;
  camera?: Camera;
  actors: Actor[];
  lines: Line[];
  emoji?: string;
  // phone_app only: what the phone screen shows
  phone?: {
    screen: 'book_seat' | 'driver_bids' | 'trip_list' | 'chat';
    from?: string;
    to?: string;
    bids?: { driver: string; price: string; vehicle?: string }[];
  };
}

export interface Story {
  date: string;
  pillar: string;
  title_si: string;
  hook_text: string; // big text in the first 2 seconds
  scenes: Scene[];
  end_card?: { line1: string; line2?: string };
}

export interface TimedLine {
  scene: number;
  line: number;
  speaker: CharacterId;
  text: string;
  start: number; // seconds
  end: number;
}

export interface TimedScene {
  index: number;
  start: number;
  end: number;
}

export interface Timeline {
  audio: string; // file name inside public/
  music?: string | null;
  duration: number; // seconds, includes end card
  end_card_start: number;
  lines: TimedLine[];
  scenes: TimedScene[];
}

export interface ReelProps {
  story: Story;
  timeline: Timeline;
  [key: string]: unknown;
}
