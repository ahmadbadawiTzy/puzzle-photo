export interface VideoConstraints {
  audio: boolean;
  video: MediaTrackConstraints | boolean;
}

const IDEAL_CONSTRAINTS: VideoConstraints = {
  audio: false,
  video: {
    width: { ideal: 1280 },
    height: { ideal: 720 },
    facingMode: 'user',
  },
};

const LOOSE_CONSTRAINTS: VideoConstraints = {
  audio: false,
  video: true,
};

export class Camera {
  private static stream: MediaStream | null = null;

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices && !!navigator.mediaDevices.getUserMedia;
  }

  static async start(videoElement: HTMLVideoElement): Promise<MediaStream> {
    if (!videoElement) throw new Error('camera requires a <video> element');
    if (Camera.stream) Camera.stop();

    try {
      Camera.stream = await navigator.mediaDevices.getUserMedia(IDEAL_CONSTRAINTS);
    } catch (err) {
      const name = (err as { name?: string })?.name;
      if (name === 'OverconstrainedError') {
        Camera.stream = await navigator.mediaDevices.getUserMedia(LOOSE_CONSTRAINTS);
      } else {
        throw err;
      }
    }

    videoElement.srcObject = Camera.stream;
    await videoElement.play().catch(() => undefined);
    return Camera.stream;
  }

  static getStream(): MediaStream | null {
    return Camera.stream;
  }

  static stop(): void {
    if (Camera.stream) {
      Camera.stream.getTracks().forEach((t) => t.stop());
      Camera.stream = null;
    }
  }
}
