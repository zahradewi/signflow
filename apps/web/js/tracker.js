import {
  HandLandmarker,
  FilesetResolver,
  DrawingUtils,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

export async function createTracker({ video, canvas, onFrame }) {
  const ctx = canvas.getContext("2d");
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );
  const handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
      delegate: "GPU",
      },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.4,
    minHandPresenceConfidence: 0.4,
    minTrackingConfidence: 0.4,
  });

  const drawer = new DrawingUtils(ctx);
  let stream = null;
  let running = false;
  let lastTime = -1;
  let facing = "user"; // "user" = depan, "environment" = belakang

  async function openStream() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
    });
    video.srcObject = stream;
    await video.play();
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    lastTime = -1;
    // Kamera depan ditampilkan seperti cermin, kamera belakang tidak
    const settings = stream.getVideoTracks()[0].getSettings();
    const mode = settings.facingMode || facing;
    video.parentElement.classList.toggle("rear", mode === "environment");
  }

  function loop() {
    if (!running) return;
    if (video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const result = handLandmarker.detectForVideo(video, performance.now());
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const lm of result.landmarks) {
        drawer.drawConnectors(lm, HandLandmarker.HAND_CONNECTIONS, {
          color: "#00FF88",
          lineWidth: 3,
        });
        drawer.drawLandmarks(lm, { color: "#FF3366", radius: 3 });
      }
      onFrame(result.landmarks, video.videoWidth, video.videoHeight);
    }
    requestAnimationFrame(loop);
  }

  return {
    async start() {
      await openStream();
      running = true;
      requestAnimationFrame(loop);
    },
    async switchCamera() {
      facing = facing === "user" ? "environment" : "user";
      if (!running) {
        video.parentElement.classList.toggle("rear", facing === "environment");
        return facing;
      }
      running = false; // jeda deteksi selama kamera berganti
      await openStream();
      running = true;
      requestAnimationFrame(loop);
      return facing;
    },
    stop() {
      running = false;
      if (stream) stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}