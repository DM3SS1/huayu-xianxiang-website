export const fullTiltPhases = [
  {
    id: 'vtol',
    title: '垂直起飞',
    summary: '旋翼朝上提供升力',
    description: '六组旋翼向上提供升力，带动飞机垂直离地并爬升。',
    frameCount: 60,
    reverse: false,
    start: 0,
  },
  {
    id: 'transition',
    title: '倾转过渡',
    summary: '旋翼逐步转向前方',
    description: '旋翼逐步向前倾转，飞机开始加速。机翼随速度提升逐渐分担升力。',
    frameCount: 300,
    reverse: true,
    start: 0.25,
  },
  {
    id: 'cruise',
    title: '固定翼巡航',
    summary: '机翼承担主要升力',
    description: '机翼承担主要升力，旋翼持续提供向前的推力，飞机进入平飞巡航。',
    frameCount: 60,
    reverse: false,
    start: 0.75,
  },
] as const;

export type FullTiltPhase = (typeof fullTiltPhases)[number];

export function fullTiltFrameUrl(phase: FullTiltPhase, index: number) {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const frame = phase.reverse ? phase.frameCount - index : index + 1;
  return `${base}/videos/full-tilt/${phase.id}/${String(frame).padStart(4, '0')}.webp`;
}
