import type { AnimationClip, AnimationSettings } from '@/app/animator/types'
import { computeSequenceTiming, resolveSequenceAtTime } from '@/funcs/scene.fun'

export interface PlaybackCallbacks {
    onFrame: (frame: number) => void
    onStateChange: (isPlaying: boolean) => void
}

/**
 * Time-based animation playback controller using requestAnimationFrame.
 * Advances frames accurately according to wall-clock time rather than ticks.
 */
export class AnimationPlaybackController {
    private isPlaying = false
    private currentFrame = 0
    private exactFrame = 0
    private lastTimestamp = 0
    private animationFrameId: number | null = null

    private fps: number
    private startFrame: number
    private endFrame: number
    private loop: boolean

    private callbacks: PlaybackCallbacks

    constructor(settings: AnimationSettings, callbacks: PlaybackCallbacks) {
        this.fps = settings.fps || 24
        this.startFrame = settings.startFrame || 0
        this.endFrame = settings.endFrame || 60
        this.loop = settings.loop !== undefined ? settings.loop : true
        this.currentFrame = this.startFrame
        this.exactFrame = this.startFrame
        this.callbacks = callbacks
    }

    public updateSettings(settings: Partial<AnimationSettings>): void {
        if (settings.fps !== undefined) this.fps = Math.max(1, settings.fps)
        if (settings.startFrame !== undefined) this.startFrame = settings.startFrame
        if (settings.endFrame !== undefined) this.endFrame = settings.endFrame
        if (settings.loop !== undefined) this.loop = settings.loop

        // Clamp current frame within new range
        if (this.currentFrame < this.startFrame) {
            this.seek(this.startFrame)
        } else if (this.currentFrame > this.endFrame) {
            this.seek(this.endFrame)
        }
    }

    public getIsPlaying(): boolean {
        return this.isPlaying
    }

    public getCurrentFrame(): number {
        return this.currentFrame
    }

    public play(): void {
        if (this.isPlaying) return

        // If at or past end, restart from beginning
        if (this.currentFrame >= this.endFrame) {
            this.exactFrame = this.startFrame
            this.currentFrame = this.startFrame
            this.callbacks.onFrame(this.currentFrame)
        }

        this.isPlaying = true
        this.lastTimestamp = performance.now()
        this.callbacks.onStateChange(true)
        this.scheduleNextTick()
    }

    public pause(): void {
        if (!this.isPlaying) return

        this.isPlaying = false
        if (this.animationFrameId !== null) {
            cancelAnimationFrame(this.animationFrameId)
            this.animationFrameId = null
        }
        this.callbacks.onStateChange(false)
    }

    public stop(): void {
        this.pause()
        this.seek(this.startFrame)
    }

    public toggle(): void {
        if (this.isPlaying) {
            this.pause()
        } else {
            this.play()
        }
    }

    public seek(frame: number): void {
        const clamped = Math.max(this.startFrame, Math.min(this.endFrame, Math.round(frame)))
        this.currentFrame = clamped
        this.exactFrame = clamped
        this.callbacks.onFrame(this.currentFrame)
    }

    public step(delta: number): void {
        this.pause()
        this.seek(this.currentFrame + delta)
    }

    public destroy(): void {
        this.pause()
    }

    private scheduleNextTick(): void {
        if (!this.isPlaying) return
        this.animationFrameId = requestAnimationFrame(this.tick.bind(this))
    }

    private tick(now: number): void {
        if (!this.isPlaying) return

        const deltaSeconds = (now - this.lastTimestamp) / 1000
        this.lastTimestamp = now

        // Advance exact frame by delta seconds * fps
        this.exactFrame += deltaSeconds * this.fps

        const span = this.endFrame - this.startFrame

        if (span <= 0) {
            this.currentFrame = this.startFrame
            this.callbacks.onFrame(this.currentFrame)
            this.pause()
            return
        }

        if (this.exactFrame > this.endFrame) {
            if (this.loop) {
                // Loop back to start
                const overflow = (this.exactFrame - this.startFrame) % span
                this.exactFrame = this.startFrame + overflow
            } else {
                this.exactFrame = this.endFrame
                this.currentFrame = this.endFrame
                this.callbacks.onFrame(this.currentFrame)
                this.pause()
                return
            }
        }

        const newFrame = Math.floor(this.exactFrame)
        if (newFrame !== this.currentFrame) {
            this.currentFrame = Math.max(this.startFrame, Math.min(this.endFrame, newFrame))
            this.callbacks.onFrame(this.currentFrame)
        }

        this.scheduleNextTick()
    }
}

export interface SequencePlaybackStep {
    clipIndex: number
    clipId: string
    localFrame: number
    elapsedSec: number
    totalDurationSec: number
}

export interface SequencePlaybackCallbacks {
    onStep: (step: SequencePlaybackStep) => void
    onStateChange: (isPlaying: boolean) => void
}

/**
 * Coordinates full-sequence playback across ordered clips, switching active clip
 * cleanly at exact clip boundaries without blending adjacent clip frames.
 */
export class SequencePlaybackController {
    private isPlaying = false
    private clips: AnimationClip[] = []
    private elapsedSec = 0
    private lastTimestamp = 0
    private animationFrameId: number | null = null
    private loop = false
    private callbacks: SequencePlaybackCallbacks

    constructor(
        clips: AnimationClip[],
        callbacks: SequencePlaybackCallbacks,
        loop = false
    ) {
        this.clips = clips
        this.callbacks = callbacks
        this.loop = loop
    }

    public updateClips(clips: AnimationClip[]): void {
        this.clips = clips
    }

    public setLoop(loop: boolean): void {
        this.loop = loop
    }

    public getIsPlaying(): boolean {
        return this.isPlaying
    }

    public playFromClip(clipId: string | null, localFrame = 0): void {
        if (this.clips.length === 0) return

        const timing = computeSequenceTiming(this.clips)
        const entry = timing.entries.find(e => e.clipId === clipId) ?? timing.entries[0]
        const offsetFrames = Math.max(0, localFrame - entry.localStartFrame)
        this.elapsedSec = entry.startSec + offsetFrames / Math.max(1, entry.fps)

        if (this.elapsedSec >= timing.totalDurationSec - 0.0001) {
            this.elapsedSec = 0
        }

        this.isPlaying = true
        this.lastTimestamp = performance.now()
        this.callbacks.onStateChange(true)
        this.emitCurrentStep()
        this.scheduleNextTick()
    }

    public pause(): void {
        if (!this.isPlaying) return
        this.isPlaying = false
        if (this.animationFrameId !== null) {
            cancelAnimationFrame(this.animationFrameId)
            this.animationFrameId = null
        }
        this.callbacks.onStateChange(false)
    }

    public stop(): void {
        this.pause()
        this.elapsedSec = 0
        this.emitCurrentStep()
    }

    public destroy(): void {
        this.pause()
    }

    private emitCurrentStep(): void {
        const timing = computeSequenceTiming(this.clips)
        const resolved = resolveSequenceAtTime(this.clips, this.elapsedSec)
        if (!resolved) return

        this.callbacks.onStep({
            clipIndex: resolved.clipIndex,
            clipId: resolved.clip.id,
            localFrame: resolved.localFrame,
            elapsedSec: resolved.clampedElapsedSec,
            totalDurationSec: timing.totalDurationSec
        })
    }

    private scheduleNextTick(): void {
        if (!this.isPlaying) return
        this.animationFrameId = requestAnimationFrame(this.tick.bind(this))
    }

    private tick(now: number): void {
        if (!this.isPlaying) return
        const deltaSeconds = Math.max(0, (now - this.lastTimestamp) / 1000)
        this.lastTimestamp = now

        const timing = computeSequenceTiming(this.clips)
        if (timing.totalDurationSec <= 0) {
            this.pause()
            return
        }

        this.elapsedSec += deltaSeconds

        if (this.elapsedSec >= timing.totalDurationSec) {
            if (this.loop) {
                this.elapsedSec = this.elapsedSec % timing.totalDurationSec
            } else {
                const lastEntry = timing.entries[timing.entries.length - 1]
                this.elapsedSec = timing.totalDurationSec
                if (lastEntry) {
                    this.callbacks.onStep({
                        clipIndex: lastEntry.clipIndex,
                        clipId: lastEntry.clipId,
                        localFrame: lastEntry.localEndFrame,
                        elapsedSec: timing.totalDurationSec,
                        totalDurationSec: timing.totalDurationSec
                    })
                }
                this.pause()
                return
            }
        }

        this.emitCurrentStep()
        this.scheduleNextTick()
    }
}
