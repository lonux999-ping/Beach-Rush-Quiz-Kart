// Semua angka gameplay & tuning utama.
// Nilai gameplay inti mengikuti README §10 (sumber kebenaran).
export const CONFIG = {
  // --- Gameplay inti (README §10) ---
  LAPS: 3,
  QUIZ_TIME_MS: 10000,
  QUIZ_FREEZE_VEHICLE: true,
  QUIZ_BRAKE_MS: 500,
  STUN_MS: 5000,
  BOOST_MS: 3000,
  BOOST_MULT: 1.4,
  ROCKET_SPIN_MS: 2000,
  HIT_IMMUNITY_MS: 1500,
  QUIZBOX_RESPAWN_MS: 8000,
  MAX_PLAYERS: 8,
  SERVER_TICK_HZ: 20,
  INPUT_HZ: 30,

  // --- Render ---
  RENDER: {
    maxPixelRatio: 2,
    shadowMapSize: 2048,
    toneMappingExposure: 1.05,
    cameraFov: 62,
    cameraNear: 0.4,
    cameraFar: 2600,
  },

  // --- Kamera chase ---
  CAMERA: {
    distance: 11.5,
    height: 5.2,
    lookAhead: 9,
    lookHeight: 1.8,
    followLambda: 5.5,
    minTerrainClearance: 2.2,
  },

  // --- Dunia ---
  WORLD: {
    size: 1200,
    segments: 220,
    seaLevel: 0,
    shoreZ: 170,
    trackFlattenRadius: 30,
  },

  // --- Trek ---
  TRACK: {
    width: 17,
    halfWidth: 8.5,
    shoulder: 3,
    wallSpeedLoss: 0.7,
    wallAlignStrength: 0.35,
    sampleSpacing: 4,
    checkpointCount: 4,
    gridSlots: 8,
    gridRowSpacing: 7,
    gridColumnOffset: 3.1,
    gridFirstRowOffset: 12,
  },

  // --- Kendaraan: stat 1-10 sesuai README §4.2 ---
  VEHICLES: [
    {
      id: 'motorcycle',
      name: 'Motor',
      tagline: 'Lincah & akselerasi terbaik, rapuh di pasir lepas',
      color: 0xff7a59,
      stats: { topSpeed: 9, acceleration: 8, handling: 9, sandGrip: 4, weight: 2 },
    },
    {
      id: 'sedan',
      name: 'Sedan',
      tagline: 'Seimbang di jalur padat, nyaman di trek',
      color: 0x2ec4b6,
      stats: { topSpeed: 8, acceleration: 6, handling: 7, sandGrip: 3, weight: 5 },
    },
    {
      id: 'jeep',
      name: 'Jeep',
      tagline: 'Raja pasir lepas, bobot paling kuat',
      color: 0xffc94d,
      stats: { topSpeed: 6, acceleration: 7, handling: 5, sandGrip: 9, weight: 8 },
    },
  ],

  // --- Tuning fisika arcade (diturunkan dari stat di atas) ---
  VEHICLE_PHYSICS: {
    baseTopSpeed: 22,
    topSpeedPerStat: 2,
    baseAcceleration: 10,
    accelerationPerStat: 2,
    baseSteerRate: 1.1,
    steerPerHandling: 0.09,
    brakePower: 42,
    reverseSpeed: 10,
    drag: 0.5,
    steerMinSpeed: 6,
    driftSteerMult: 1.35,
    driftMaxSlip: 0.4,
    driftGripRecovery: 3.5,
    driftSpeedLoss: 0.12,
    pitchLambda: 8,
    rollLambda: 8,
    rideHeight: 0.02,
    groundSampleDistance: 2,
  },

  // --- Efek permukaan trek ---
  SURFACES: {
    hardSand: { speed: 1, handling: 1, gripPenalty: false },
    looseSand: { speed: 1, handling: 1, gripPenalty: true },
    shallowWater: { speed: 0.82, handling: 0.85, gripPenalty: false },
    offTrack: { speed: 1, handling: 0.9, gripPenalty: true },
  },

  // --- Balapan ---
  RACE: {
    countdownSeconds: 3,
    positionUpdateHz: 4,
  },

  // --- Multiplayer ---
  MULTIPLAYER: {
    countdownSeconds: 5,
    roomCodeLength: 6,
    maxNameLength: 16,
    inputRateLimitHz: 45,
    interpolationDelayMs: 120,
    snapshotBufferSize: 12,
    resultGraceSeconds: 20,
  },

  // --- Bot (singleplayer) ---
  BOTS: {
    count: 7,
    names: ['Kepiting', 'Hiu', 'Penyu', 'Gurita', 'Bintang Laut', 'Ubur-ubur', 'Lumba-lumba'],
    difficultyCycle: ['normal', 'hard', 'easy', 'normal', 'hard', 'easy', 'normal'],
    difficulty: {
      easy: { speed: 0.84, steerGain: 1.4, lookAhead: 0.016 },
      normal: { speed: 0.92, steerGain: 1.8, lookAhead: 0.013 },
      hard: { speed: 0.98, steerGain: 2.1, lookAhead: 0.011 },
    },
  },

  // --- Quiz Box ---
  QUIZ: {
    boxCount: 4,
    rowCount: 3,
    rowHalfWidth: 6.3,
    pickupCooldownMs: 3000,
    pickupRadius: 3.6,
    boxHeight: 1.5,
    answerToleranceMs: 300,
    botDelayMinMs: 3000,
    botDelayMaxMs: 8000,
    botAccuracy: { easy: 0.55, normal: 0.65, hard: 0.75 },
  },

  // --- Item & proyektil ---
  ITEM: {
    boostFov: 8,
    rocketSpeed: 60,
    rocketTurnRate: 2.6,
    rocketLife: 6,
    rocketHitRadius: 2.6,
    rocketSpawnOffset: 1.8,
    rocketHeight: 0.9,
    explosionMs: 500,
  },

  // --- Partikel (debu, percikan air, boost) ---
  PARTICLES: {
    max: 420,
    dust: { color: 0xe8c48f, rate: 26, size: 0.55, life: 0.6, speed: 2.2, up: 1.4, spread: 0.5, gravity: -2.5 },
    splash: { color: 0xd8f4ff, rate: 20, size: 0.42, life: 0.5, speed: 2.6, up: 2.2, spread: 0.6, gravity: -5 },
    boost: { color: 0xffb347, rate: 40, size: 0.45, life: 0.35, speed: 3.5, up: 0.8, spread: 0.3, gravity: 0 },
  },

  // --- Audio prosedural ---
  AUDIO: {
    masterVolume: 0.35,
    musicVolume: 0.05,
    musicStepMs: 280,
    engineVolume: 0.05,
  },

  // --- Stik / gamepad (standard mapping) ---
  GAMEPAD: {
    deadzone: 0.18,
    steerAxis: 0,
    throttleButton: 7, // RT
    brakeButton: 6, // LT
    driftButton: 0, // A
    itemButton: 2, // X
    dpadUp: 12,
    dpadDown: 13,
    dpadLeft: 14,
    dpadRight: 15,
  },

  // --- Lingkungan ---
  ENV: {
    palmCount: 70,
    rockCount: 55,
    bushCount: 140,
    cloudCount: 14,
    shadowCameraSize: 80,
    sunOffset: [180, 260, -140],
    fogNear: 240,
    fogFar: 950,
  },

  // --- Palet warna ---
  COLORS: {
    skyTop: 0x2f7fd0,
    skyMid: 0xbfe3ff,
    skyHorizon: 0xffd9a3,
    sun: 0xfff3cf,
    fog: 0xffdcb0,

    waterDeep: 0x0c5a86,
    waterShallow: 0x38d0c4,
    foam: 0xffffff,

    sandWet: 0xd9b273,
    sandDry: 0xf3dda0,
    sandDune: 0xeab264,
    sandHigh: 0xde9a4c,

    roadHard: 0xf0d9a5,
    roadLoose: 0xd8a468,
    roadWater: 0xb9bfa0,

    stripeA: 0xffffff,
    stripeB: 0xff7a59,

    palmTrunk: 0x8a5a33,
    palmLeaf: 0x35a24b,
    palmLeafDark: 0x26803a,
    coconut: 0x5c3a1f,
    rock: 0x8f8578,
    bush: 0x4caf50,
    cloud: 0xffffff,

    startBanner: 0xff7a59,
    wood: 0x9c6b3e,
    woodDark: 0x6e4626,
    umbrellaA: 0xff6b6b,
    umbrellaB: 0xffffff,
    umbrellaC: 0x2ec4b6,
  },
};
