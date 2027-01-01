import Phaser from "phaser";
import { levels } from "../data/levels.js";
import {
  drawIceCaveBackdrop,
  drawDeepSeaBackdrop,
  drawNightForestBackdrop,
  drawCrystalCaveBackdrop,
  drawGrasslandsBackdrop,
  bakeGrassPlatform,
  bakeWoodPlatform,
  drawSkyKingdomBackdrop,
  bakeSkyIslandPlatform,
  bakeMarblePlatform,
  bakeCloudPlatform,
  drawVolcanoBackdrop,
  bakeBasaltPlatform,
  bakeObsidianPlatform,
  drawSwampBackdrop,
  bakeMudPlatform,
  bakeMossyLogPlatform,
  bakeRustyPlatform,
  drawDesertBackdrop,
  bakeDesertGround,
  bakeRuinBlock,
  bakeCarpetPlatform,
  bakeCityMovingPlatform,
  drawCityBackdrop,
  drawTempleBackdrop,
  bakeTempleGround,
  bakeTempleBlock,
  bakeTempleMovingPlatform,
  drawGraveyardBackdrop,
  bakeGraveGround,
  bakeTombSlab,
  bakeGraveMovingPlatform,
} from "../utils/Backdrops.js";
import {
  setupVolcanoHazards,
  setupSwampHazards,
  setupDesertHazards,
  setupCityHazards,
  setupTempleHazards,
  setupGraveyardHazards,
} from "../utils/Hazards.js";
import {
  DIFFICULTIES,
  getDifficulty,
  scaleEnemySpeed,
} from "../data/Difficulty.js";
import SoundManager from "../utils/SoundManager.js";
import Particles from "../utils/Particles.js";
import { fadeInScene, fadeToScene, FADE } from "../utils/Transitions.js";

// 🪂 Player gravity. The total pull = 300 (world gravity, main.js) + the player's own value below.
//   Going UP is unchanged, so the jump is exactly as high as before (apex ~164px).
//   Coming DOWN is heavier, so you land sooner and enemies have less time to catch you in mid-air.
export const RISE_GRAVITY = 800; // total 1100
export const FALL_GRAVITY = 1570; // total 1870  (1.7x heavier). Raise for a snappier drop, lower for floatier.
export const MAX_FALL_SPEED = 600; // stays below 16px per 60Hz step, so thin platforms cannot be skipped

// 📱 Returns a copy of the level moved to the right, with extra ground added at the start, so the player
// begins in the middle of the screen (clear of the touch buttons in the bottom corners).
function withRoomAtStart(level, screenWidth) {
  const extra = Math.max(0, Math.ceil(screenWidth / 2 - level.playerStart[0]));
  const moveX = ([x, ...rest]) => [x + extra, ...rest];

  const moved = {
    ...level,
    worldWidth: level.worldWidth + extra,
    flagX: level.flagX + extra,
    playerStart: moveX(level.playerStart),
    platforms: level.platforms.map(moveX),
    coins: level.coins.map(moveX),
    movingPlatforms: (level.movingPlatforms || []).map(moveX),
    // enemies also have their patrol range: [x, y, patrolLeft, patrolRight, ...]
    enemies: level.enemies.map(([x, y, left, right, ...rest]) => [
      x + extra,
      y,
      left + extra,
      right + extra,
      ...rest,
    ]),
    checkpoints: (level.checkpoints || []).map((x) => x + extra),
    fallingRocks: (level.fallingRocks || []).map((x) => x + extra),
  };
  [
    "lavaPools",
    "toxicPools",
    "quicksand",
    "crumblingPlatforms",
    "breakingPlatforms",
    "sinkingPlatforms",
    "collapsingBlocks",
    "collapsingPlatforms",
    "electricalTraps",
    "exposedCables",
    "spikePits",
    "floorSpikes",
    "spikeTraps",
    "poisonPlants",
    "illusionPlatforms",
    "vanishingPlatforms",
    "ghostPlatforms",
  ].forEach((key) => {
    if (level[key]) moved[key] = level[key].map(moveX);
  });

  // Stretch the first piece of ground back to the left edge, so there's solid ground behind the player
  const first = moved.platforms.find(([x, , , h]) => x === extra && h >= 30);
  if (first) {
    first[0] = 0;
    first[2] += extra;
  }
  return moved;
}

// Which method draws each kind of enemy (used once per kind, by enemyTexture)
const ENEMY_DRAW = {
  fish: "drawFish",
  snake: "drawSnake",
  lava: "drawLavaCreature",
  demon: "drawFireDemon",
  frog: "drawMutantFrog",
  bug: "drawToxicBug",
  scorpion: "drawScorpion",
  sand: "drawSandCreature",
  mutant: "drawMutatedCreature",
  robot: "drawRobotGuard",
  guard: "drawStoneGuard",
  viper: "drawViper",
  skeleton: "drawSkeleton",
  ghost: "drawGhost",
  slime: "drawEnemy",
};
const ENEMY_PICTURE_SIZE = 72; // big enough for the largest enemy drawing, with room to spare
// 💀 Skeleton walk: 8 poses make one full stride (two steps), and one stride covers this many pixels.
// The pose is picked from how far the skeleton has actually walked, so its feet always keep pace with
// its speed (a faster skeleton takes quicker steps, and it stands still when it stops).
const SKELETON_POSES = 8;
const SKELETON_STRIDE = 34;
const HAMSTER_DISPLAY_SIZE = 52;
const HAMSTER_FOOT_OFFSET = 4;
const HAMSTER_AIR_SPEED_MULTIPLIER = 1.08;
const HAMSTER_IDLE_FRAME_WIDTH = 384;
const HAMSTER_IDLE_FRAME_HEIGHT = 252;
const HAMSTER_IDLE_DISPLAY_WIDTH = 64;
const HAMSTER_IDLE_DISPLAY_HEIGHT = 42;

// 🐹 Hamster idle animation. The 8 poses in hamster-idle.png do NOT sit neatly inside their 384x252 grid cells:
// several poses cross the cell edges and the top and bottom rows nearly touch, so cutting the sheet into a plain
// 4x2 grid clips the hamster and makes every pose sit in a different place (the "wobble"). Instead each pose is
// registered as its own frame, cut exactly around the artwork, and pinned by the spot between its feet.
// [x, y, width, height, footX, footY] in sheet pixels; footX/footY is where the paws touch the ground.
const HAMSTER_IDLE_POSES = [
  [136, 20, 271, 232, 259.7, 249],
  [494, 6, 278, 250, 624.9, 253],
  [835, 5, 289, 251, 945.2, 253],
  [1176, 6, 251, 250, 1282.7, 253],
  [110, 257, 289, 240, 253.0, 495],
  [484, 260, 288, 237, 599.9, 495],
  [818, 261, 261, 236, 931.3, 495],
  [1146, 257, 308, 240, 1282.2, 495],
];
// Same pixel size as before (64px wide per 384px of art), so the hamster is as big as in the run and jump art.
const HAMSTER_IDLE_SCALE = HAMSTER_IDLE_DISPLAY_WIDTH / HAMSTER_IDLE_FRAME_WIDTH;
// The paws rest on the bottom of the hamster's hitbox: 20px below the player's centre.
const HAMSTER_IDLE_FEET_DY = 20;
// 8 poses at 6fps = a calm 1.3s loop. (Faster made the winks and sparkles look twitchy.)
const HAMSTER_IDLE_FRAME_RATE = 6;
const ROBO_IDLE_FRAME_WIDTH = 384;
const ROBO_IDLE_FRAME_HEIGHT = 512;
const ROBO_RUN_DISPLAY_WIDTH = 52;
const ROBO_RUN_DISPLAY_HEIGHT = 64;
const FIREGIRL_FRAME_WIDTH = 384;
const FIREGIRL_FRAME_HEIGHT = 512;
const FIREGIRL_JUMP_FRAME_HEIGHT = 256;
const FIREGIRL_DISPLAY_WIDTH = 62;
const FIREGIRL_DISPLAY_HEIGHT = 70;
const FIREGIRL_JUMP_SHEET_SCALE = FIREGIRL_FRAME_HEIGHT / FIREGIRL_JUMP_FRAME_HEIGHT; // 2
const FIREGIRL_JUMP_DISPLAY_WIDTH = FIREGIRL_DISPLAY_WIDTH * FIREGIRL_JUMP_SHEET_SCALE;
const FIREGIRL_JUMP_DISPLAY_HEIGHT =
  FIREGIRL_DISPLAY_HEIGHT * (FIREGIRL_JUMP_FRAME_HEIGHT / FIREGIRL_FRAME_HEIGHT) * FIREGIRL_JUMP_SHEET_SCALE;
  const FIREGIRL_TEXTURE_SIZE = {
  fireGirlIdle: [FIREGIRL_DISPLAY_WIDTH, FIREGIRL_DISPLAY_HEIGHT],
  fireGirlRunLeft: [FIREGIRL_DISPLAY_WIDTH, FIREGIRL_DISPLAY_HEIGHT],
  fireGirlRunRight: [FIREGIRL_DISPLAY_WIDTH, FIREGIRL_DISPLAY_HEIGHT],
  fireGirlJump: [FIREGIRL_JUMP_DISPLAY_WIDTH, FIREGIRL_JUMP_DISPLAY_HEIGHT],
  fireGirlDoubleJump: [FIREGIRL_JUMP_DISPLAY_WIDTH, FIREGIRL_JUMP_DISPLAY_HEIGHT],
};
const FIREGIRL_ANIMATION_TEXTURES = {
  "firegirl-idle": "fireGirlIdle",
  "firegirl-run-left": "fireGirlRunLeft",
  "firegirl-run-right": "fireGirlRunRight",
  "firegirl-jump": "fireGirlJump",
  "firegirl-rise": "fireGirlJump",
  "firegirl-fall": "fireGirlJump",
  "firegirl-double-jump": "fireGirlDoubleJump",
};

// 🤖 Robo is drawn by a separate picture (this.roboVisual) that follows the physics body, exactly like the
// hamster's idle/jump pictures. The physics body is set up once and is never touched when the picture changes,
// so swapping idle / run / jump art can no longer move or resize the hitbox (that is what let him sink through platforms).
//
// The jump sheet was drawn with a smaller robot (head about 15% narrower than in the idle sheet), so it is scaled up
// by ROBO_JUMP_SCALE to match. originX/originY are where the head centre and the boots sit in a jump frame
// (measured: head centre x = 202px, boots y = 470px of a 384x512 frame). They are pinned to where the idle art's
// head centre and boots are (ROBO_HEAD_DX / ROBO_FEET_DY from the player's centre), so he doesn't hover or sink
// when the art swaps.
const ROBO_JUMP_SCALE = 1.17;
const ROBO_HEAD_DX = 2; // idle art's head centre sits ~2px right of the frame centre
const ROBO_FEET_DY = 26; // idle art's boots sit 26px below the player's centre
const ROBO_VIEW = {
  idle: {
    texture: "roboIdle",
    width: ROBO_RUN_DISPLAY_WIDTH,
    height: ROBO_RUN_DISPLAY_HEIGHT,
    originX: 0.5,
    originY: 0.5,
    dx: 0,
    dy: 0,
  },
  left: {
    texture: "roboLeftRun",
    width: ROBO_RUN_DISPLAY_WIDTH,
    height: ROBO_RUN_DISPLAY_HEIGHT,
    originX: 0.5,
    originY: 0.5,
    dx: 0,
    dy: 0,
  },
  right: {
    texture: "roboRightRun",
    width: ROBO_RUN_DISPLAY_WIDTH,
    height: ROBO_RUN_DISPLAY_HEIGHT,
    originX: 0.5,
    originY: 0.5,
    dx: 0,
    dy: 0,
  },
  jump: {
    texture: "roboJump",
    width: ROBO_RUN_DISPLAY_WIDTH * ROBO_JUMP_SCALE,
    height: ROBO_RUN_DISPLAY_HEIGHT * ROBO_JUMP_SCALE,
    originX: 202 / ROBO_IDLE_FRAME_WIDTH,
    originY: 470 / ROBO_IDLE_FRAME_HEIGHT,
    dx: ROBO_HEAD_DX,
    dy: ROBO_FEET_DY,
  },
};

export default class GameScene extends Phaser.Scene {
  constructor() {
    super("GameScene");
  }

  preload() {
    this.load.spritesheet("player", "/assets/dude.png", {
      frameWidth: 32,
      frameHeight: 48,
    });
    this.load.spritesheet("hamsterRun", "/assets/hamster-run.png", {
      frameWidth: 440,
      frameHeight: 440,
    });

    // The idle sheet is 4 columns by 2 rows, unlike the square run sheet.
    this.load.spritesheet("hamsterIdle", "/assets/hamster-idle.png", {
      frameWidth: HAMSTER_IDLE_FRAME_WIDTH,
      frameHeight: HAMSTER_IDLE_FRAME_HEIGHT,
    });
    this.load.spritesheet("hamsterJump", "/assets/hamster-jump.png", {
      frameWidth: HAMSTER_IDLE_FRAME_WIDTH,
      frameHeight: HAMSTER_IDLE_FRAME_HEIGHT,
    });
    this.load.spritesheet("roboIdle", "/assets/Robo-idle.png", {
      frameWidth: ROBO_IDLE_FRAME_WIDTH,
      frameHeight: ROBO_IDLE_FRAME_HEIGHT,
    });
    this.load.spritesheet("roboJump", "/assets/Robo-jump.png", {
      frameWidth: ROBO_IDLE_FRAME_WIDTH,
      frameHeight: ROBO_IDLE_FRAME_HEIGHT,
    });
    this.load.spritesheet("roboLeftRun", "/assets/Robo-left-run.png", {
      frameWidth: 312,
      frameHeight: 416,
    });
    this.load.spritesheet("roboRightRun", "/assets/Robo-right-run.png", {
      frameWidth: 384,
      frameHeight: 512,
    });
    this.load.spritesheet("fireGirlIdle", "/assets/Chibi Fire Girl idle.png", {
      frameWidth: FIREGIRL_FRAME_WIDTH,
      frameHeight: FIREGIRL_FRAME_HEIGHT,
    });
    this.load.spritesheet(
      "fireGirlRunLeft",
      "/assets/Chibi Fire Girl left run sprite sheet.png",
      {
        frameWidth: FIREGIRL_FRAME_WIDTH,
        frameHeight: FIREGIRL_FRAME_HEIGHT,
      },
    );
    this.load.spritesheet(
      "fireGirlRunRight",
      "/assets/Chibi Girl right Running Sprite Sheet.png",
      {
        frameWidth: FIREGIRL_FRAME_WIDTH,
        frameHeight: FIREGIRL_FRAME_HEIGHT,
      },
    );
    this.load.spritesheet(
      "fireGirlJump",
      "/assets/Chibi Fire Girl Jump-1.png",
      {
        frameWidth: FIREGIRL_FRAME_WIDTH,
        frameHeight: FIREGIRL_JUMP_FRAME_HEIGHT,
      },
    );
    this.load.spritesheet(
      "fireGirlDoubleJump",
      "/assets/Chibi Fire Girl Jump-2.png",
      {
        frameWidth: FIREGIRL_FRAME_WIDTH,
        frameHeight: FIREGIRL_JUMP_FRAME_HEIGHT,
      },
    );
    this.load.audio("levelMusicEasy", "/assets/audio/Easy.mp3");
    this.load.audio("levelMusicHard", "/assets/audio/Hard.mp3");
  }

  create() {
    fadeInScene(this, FADE.fadeIn);
    // 👇 Load current level data
    const levelIndex = this.registry.get("currentLevel") || 0;
    this.currentLevel = levelIndex;
    const levelData = withRoomAtStart(
      levels[levelIndex],
      this.cameras.main.width,
    );

    // Use levelData for everything
    const WORLD_WIDTH = levelData.worldWidth;

    // 🔊 Init sound
    SoundManager.init(this);

    this.gameOver = false;
    this.gameWon = false;

    // Level data (levels.js) is laid out for a 600px-tall world; the camera follows the player
    const WORLD_HEIGHT = 600;
    this.worldWidth = WORLD_WIDTH;
    this.worldHeight = WORLD_HEIGHT;
    this.playerStart = levelData.playerStart;
    this.respawnPoint = [...levelData.playerStart]; // moves forward when you touch a checkpoint
    this.difficultyKey = getDifficulty(this.registry); // chosen on the Menu
    this.difficulty = DIFFICULTIES[this.difficultyKey];
    SoundManager.startBackground(
      this,
      this.difficultyKey === "hard" ? "levelMusicHard" : "levelMusicEasy",
    );

    this.physics.world.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // 🎨 Background
    if (levelData.theme === "grass") {
      // ☀️ Grasslands: sun, snowy mountains, rolling hills with trees, fluffy clouds, birds (see src/utils/Backdrops.js)
      drawGrasslandsBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "graveyard") {
      // 🪦 The Haunted Grounds: full moon, chapel on the hill, gravestones, crypts, fog, wisps and bats (see src/utils/Backdrops.js)
      drawGraveyardBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "temple") {
      // 🏛️ Lost Civilization: jungle canopy, shafts of sunlight, temple pyramids, ruins, vines and golden dust (see src/utils/Backdrops.js)
      drawTempleBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "city") {
      // 🌃 Urban Nightmare: midnight skyline, neon signs, street lamps, fog and rain (see src/utils/Backdrops.js)
      drawCityBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "desert") {
      // 🏜️ Lost Sands: blazing sun, pyramids, ruins in the dunes, vultures, blowing sand (see src/utils/Backdrops.js)
      drawDesertBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "swamp") {
      // ☣️ Toxic Swamp: smog, factories, dead trees with moss, toxic haze, reeds and barrels (see src/utils/Backdrops.js)
      drawSwampBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "volcano") {
      // 🌋 Magma Falls: smoking volcanoes, falls of magma, red-lit rocks, embers and ash (see src/utils/Backdrops.js)
      drawVolcanoBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "sunset") {
      // 🏰 Sky Kingdom: sunset sky, setting sun, castles on far islands, a sea of clouds, birds (see src/utils/Backdrops.js)
      drawSkyKingdomBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "crystal") {
      // 💎 Crystal Cave: purple cave, glowing crystals on the floor and ceiling, sparkles (see src/utils/Backdrops.js)
      drawCrystalCaveBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "ice") {
      // 🧊 Ice Cave: cold gradient, layered silhouettes and drifting snow (see src/utils/Backdrops.js)
      drawIceCaveBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "sea") {
      // 🌊 Deep Sea: light rays, rocks and kelp, rising bubbles (see src/utils/Backdrops.js)
      drawDeepSeaBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else if (levelData.theme === "forest") {
      // 🦉 Night Owl: moon and stars, pine silhouettes, fog along the top, owls and fireflies (see src/utils/Backdrops.js)
      drawNightForestBackdrop(this, {
        colors: levelData.background,
        worldWidth: WORLD_WIDTH,
        worldHeight: WORLD_HEIGHT,
      });
    } else {
      const bg = this.add.graphics();
      bg.fillGradientStyle(...levelData.background, 1);
      bg.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      bg.setScrollFactor(0.1);
    }

    // ☁️ Clouds (only on the plain sky levels, not in the cave or under the sea)
    if (!levelData.theme) {
      const cloudGraphics = this.add.graphics();
      cloudGraphics.fillStyle(0xffffff, 0.9);
      const cloudPositions = [];
      for (let cx = 200; cx < WORLD_WIDTH; cx += 400) cloudPositions.push(cx);
      cloudPositions.forEach((x) => {
        const y = Phaser.Math.Between(60, 180);
        cloudGraphics.fillEllipse(x, y, 120, 50);
        cloudGraphics.fillEllipse(x + 40, y - 20, 80, 40);
        cloudGraphics.fillEllipse(x - 30, y - 10, 70, 35);
      });
      cloudGraphics.setScrollFactor(0.2);
    }

    // 🧱 Platform data from the level: [x, y, width, height] -> add colour
    const platformData = levelData.platforms.map(([x, y, w, h]) => [
      x,
      y,
      w,
      h,
      h >= 30 ? levelData.groundColor : levelData.platformColor,
    ]);

    this.platforms = this.physics.add.staticGroup();
    this.platformData = platformData;

    // 🌱 On the Grasslands, platforms are grass-topped soil (drawn once into a picture each)
    // 🏝️ In the Sky Kingdom, the ground is floating island rock and the small platforms are marble slabs
    // 🪨 In Magma Falls, everything is basalt with glowing cracks
    const grassy = levelData.theme === "grass";
    const skyKingdom = levelData.theme === "sunset";
    const volcanic = levelData.theme === "volcano";
    // 🟫 In the Toxic Swamp, the ground is mud and the floating platforms are mossy logs
    const swampy = levelData.theme === "swamp";
    // 🟨 In the Lost Sands, the ground is sand over sandstone and the floating platforms are ruin blocks
    const desert = levelData.theme === "desert";
    const city = levelData.theme === "city";
    // 🏛️ In the Lost Civilization, the ground is mossy temple floor and the floating platforms are carved stones
    const temple = levelData.theme === "temple";
    // 🪦 In the Haunted Grounds, the ground is graveyard earth and the floating platforms are grave slabs
    const graveyard = levelData.theme === "graveyard";

    this.plainPlatforms = []; // the ones drawn as shapes, which moveWorld() hides while off screen

    platformData.forEach(([x, y, w, h, color], i) => {
      if (grassy) {
        const key = `grass_platform_${i}`;
        const over = bakeGrassPlatform(this, key, w, h, h < 30, i);
        this.add.image(x, y - over, key).setOrigin(0, 0);
      } else if (graveyard) {
        const key = `grave_platform_${i}`;
        if (h >= 30) {
          const over = bakeGraveGround(this, key, w, h, i);
          this.add.image(x, y - over, key).setOrigin(0, 0);
        } else {
          bakeTombSlab(this, key, w, h, i);
          this.add.image(x, y, key).setOrigin(0, 0);
        }
      } else if (temple) {
        const key = `temple_platform_${i}`;
        if (h >= 30) {
          const over = bakeTempleGround(this, key, w, h, i);
          this.add.image(x, y - over, key).setOrigin(0, 0);
        } else {
          bakeTempleBlock(this, key, w, h, i);
          this.add.image(x, y, key).setOrigin(0, 0);
        }
      } else if (city) {
        const key = `city_platform_${i}`;
        bakeCityMovingPlatform(this, key, w, h, i);
        this.add.image(x, y, key).setOrigin(0, 0);
      } else if (desert) {
        const key = `desert_platform_${i}`;
        if (h >= 30) {
          const over = bakeDesertGround(this, key, w, h, i);
          this.add.image(x, y - over, key).setOrigin(0, 0);
        } else if (city) {
          const key = `city_platform_${i}`;
          bakeCityMovingPlatform(this, key, w, h, i);
          this.add.image(x, y, key).setOrigin(0, 0);
        } else {
          bakeRuinBlock(this, key, w, h, i);
          this.add.image(x, y, key).setOrigin(0, 0);
        }
      } else if (swampy) {
        const key = `swamp_platform_${i}`;
        const over =
          h >= 30
            ? bakeMudPlatform(this, key, w, h, i)
            : bakeMossyLogPlatform(this, key, w, h, i);
        this.add.image(x, y - over, key).setOrigin(0, 0);
      } else if (volcanic) {
        const key = `basalt_platform_${i}`;
        const over = bakeBasaltPlatform(this, key, w, h, i, h >= 30);
        this.add.image(x, y - over, key).setOrigin(0, 0);
      } else if (skyKingdom) {
        const key = `sky_platform_${i}`;
        if (h >= 30) {
          const over = bakeSkyIslandPlatform(this, key, w, h, i);
          this.add.image(x, y - over, key).setOrigin(0, 0);
        } else {
          bakeMarblePlatform(this, key, w, h, i);
          this.add.image(x, y, key).setOrigin(0, 0);
        }
      } else {
        const gfx = this.add.graphics();
        gfx.fillStyle(color);
        gfx.fillRect(0, 0, w, h);
        gfx.fillStyle(0xffffff, 0.2);
        gfx.fillRect(0, 0, w, 4);
        gfx.x = x;
        gfx.y = y;
        this.plainPlatforms.push({ gfx, x, w });
      }

      const platform = this.platforms.create(x + w / 2, y + h / 2, null);
      platform.setDisplaySize(w, h);
      platform.refreshBody();
      platform.setVisible(false);
    });

    // 🕳️ On the Grasslands and in the Lost Sands the hills / dunes behind would make gaps in the ground
    // look like solid ground, so each gap gets a dark pit, making it obvious there's nothing to stand on
    // (gaps filled with quicksand are drawn by the quicksand itself)
    if (grassy || desert || temple || graveyard) {
      const ground = platformData
        .filter(([, , , h]) => h >= 30)
        .sort((a, b) => a[0] - b[0]);
      const quicksand = levelData.quicksand || [];
      const pits = this.add.graphics();
      for (let i = 0; i < ground.length - 1; i++) {
        const [gx, gy, gw] = ground[i];
        const gapX = gx + gw,
          gapW = ground[i + 1][0] - gapX;
        if (gapW <= 0 || quicksand.some(([qx]) => qx === gapX)) continue;
        pits.fillStyle(
          desert
            ? 0x4a2a12
            : temple
              ? 0x2a1c0e
              : graveyard
                ? 0x15162a
                : 0x2b1a0e,
          1,
        );
        pits.fillRect(gapX, gy + 8, gapW, WORLD_HEIGHT - gy);
        pits.fillStyle(
          desert
            ? 0x24140a
            : temple
              ? 0x120c06
              : graveyard
                ? 0x07070f
                : 0x120a05,
          1,
        );
        pits.fillRect(gapX + 4, gy + 14, gapW - 8, WORLD_HEIGHT - gy);
      }
    }

    // 🛗 Moving platforms: [x, y, width, moveX, speed]
    this.movingPlatforms = [];
    (levelData.movingPlatforms || []).forEach(([x, y, w, moveX, speed], i) => {
      const h = 20;
      let gfx;
      let overY = 0; // how far the picture sticks up above the platform's top
      if (grassy) {
        // 🪵 wooden planks
        bakeWoodPlatform(this, `wood_platform_${i}`, w, h, i);
        gfx = this.add.image(x, y, `wood_platform_${i}`).setOrigin(0, 0);
      } else if (desert) {
        // 🧞 flying carpets
        bakeCarpetPlatform(this, `carpet_platform_${i}`, w, h, i);
        gfx = this.add.image(x, y, `carpet_platform_${i}`).setOrigin(0, 0);
      } else if (swampy) {
        // 🔩 rusty metal plates
        bakeRustyPlatform(this, `rusty_platform_${i}`, w, h, i);
        gfx = this.add.image(x, y, `rusty_platform_${i}`).setOrigin(0, 0);
      } else if (volcanic) {
        // ⬛ obsidian slabs
        bakeObsidianPlatform(this, `obsidian_platform_${i}`, w, h, i);
        gfx = this.add.image(x, y, `obsidian_platform_${i}`).setOrigin(0, 0);
      } else if (skyKingdom) {
        // ☁️ little clouds to ride on
        overY = bakeCloudPlatform(this, `cloud_platform_${i}`, w, h, i);
        gfx = this.add
          .image(x, y - overY, `cloud_platform_${i}`)
          .setOrigin(0, 0);
      } else if (graveyard) {
        // ⛓️ iron-bound stone slabs
        bakeGraveMovingPlatform(this, `grave_moving_platform_${i}`, w, h, i);
        gfx = this.add
          .image(x, y, `grave_moving_platform_${i}`)
          .setOrigin(0, 0);
      } else if (temple) {
        // 🟨 stone slabs banded with gold
        bakeTempleMovingPlatform(this, `temple_moving_platform_${i}`, w, h, i);
        gfx = this.add
          .image(x, y, `temple_moving_platform_${i}`)
          .setOrigin(0, 0);
      } else if (city) {
        bakeCityMovingPlatform(this, `city_moving_platform_${i}`, w, h, i);
        gfx = this.add.image(x, y, `city_moving_platform_${i}`).setOrigin(0, 0);
      } else {
        gfx = this.add.graphics();
        gfx.fillStyle(levelData.platformColor);
        gfx.fillRect(0, 0, w, h);
        gfx.fillStyle(0xffffff, 0.35);
        gfx.fillRect(0, 0, w, 4);
      }

      const body = this.physics.add.image(x + w / 2, y + h / 2, null);
      body.setDisplaySize(w, h);
      body.setVisible(false);
      body.setImmovable(true);
      body.body.setAllowGravity(false);
      body.setVelocityX(speed);

      this.movingPlatforms.push({
        body,
        gfx,
        w,
        h,
        overY,
        left: x + w / 2,
        right: x + moveX + w / 2,
        speed,
        direction: 1,
      });
    });

    // 🧍 Player
    this.player = this.physics.add.sprite(
      this.playerStart[0],
      this.playerStart[1],
      "player",
    );
    // A solid wall at the far left only: you can't walk off the start of the level,
    // but you can still fall down a pit or walk off the right after the flag
    this.physics.world.setBoundsCollision(true, false, false, false);
    this.player.setCollideWorldBounds(true);
    this.player.setBounce(0);
    this.player.body.setGravityY(RISE_GRAVITY);
    this.player.body.maxVelocity.y = MAX_FALL_SPEED;

    this.physics.add.collider(this.player, this.platforms);
    this.movingPlatforms.forEach((mp) =>
      this.physics.add.collider(this.player, mp.body),
    );

    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);

    // 🎮 Controls
    this.cursors = this.input.keyboard.createCursorKeys();
    this.jumpKeys = [
      this.cursors.up,
      this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
    ];
    this.hamsterToggleKey = this.input.keyboard.addKey(
      Phaser.Input.Keyboard.KeyCodes.H,
    );
    this.hamsterMode = false;
    this.roboMode = false;
    this.wasInAir = false;

    // 🎞️ Animations (shared by the whole game, so only create them the first time a level starts)
    if (!this.anims.exists("walk")) {
      this.anims.create({
        key: "walk",
        frames: this.anims.generateFrameNumbers("player", { start: 0, end: 3 }),
        frameRate: 10,
        repeat: -1,
      });
    }

    // Hamster running animation
    if (!this.anims.exists("hamster-run")) {
      this.anims.create({
        key: "hamster-run",
        frames: this.anims.generateFrameNumbers("hamsterRun", {
          start: 0,
          end: 7,
        }),
        frameRate: 16,
        repeat: -1,
      });
    }
    // Idle loop over the 8 poses. The frames are pinned by the feet (see HAMSTER_IDLE_POSES), which is what
    // stops the old multi-pose loop from wobbling sideways, so it can animate again.
    this.setupHamsterIdleFrames();
    if (!this.anims.exists("hamster-idle")) {
      this.anims.create({
        key: "hamster-idle",
        frames: HAMSTER_IDLE_POSES.map((_, i) => ({
          key: "hamsterIdle",
          frame: `idle-pose-${i}`,
        })),
        frameRate: HAMSTER_IDLE_FRAME_RATE,
        repeat: -1,
      });
    }
    if (!this.anims.exists("robo-idle")) {
      this.anims.create({
        key: "robo-idle",
        frames: this.anims.generateFrameNumbers("roboIdle", {
          start: 0,
          end: 7,
        }),
        frameRate: 5,
        repeat: -1,
      });
    }
    // The jump sheet is 8 frames: 0 crouch, 1 push-off, 2-4 rocket boost, 5 falling, 6 landing impact, 7 recovery.
    // One 8-frame clip at a fixed speed could not match a jump whose length depends on the player (and the old
    // 10fps clip ended its landing frames while Robo was still rising), so it is split by what the body is doing:
    //   rise  frames 1-4 at 18fps (~0.22s, then holds the boost pose for the rest of the ~0.55s climb)
    //   fall  frame 5, held until he touches down
    //   land  frames 6-7 at 14fps (~0.14s), played once on touchdown
    if (!this.anims.exists("robo-jump-rise")) {
      this.anims.create({
        key: "robo-jump-rise",
        frames: this.anims.generateFrameNumbers("roboJump", {
          start: 1,
          end: 4,
        }),
        frameRate: 18,
      });
    }
    if (!this.anims.exists("robo-jump-fall")) {
      this.anims.create({
        key: "robo-jump-fall",
        frames: this.anims.generateFrameNumbers("roboJump", {
          start: 5,
          end: 5,
        }),
        frameRate: 8,
      });
    }
    if (!this.anims.exists("robo-land")) {
      this.anims.create({
        key: "robo-land",
        frames: this.anims.generateFrameNumbers("roboJump", {
          start: 6,
          end: 7,
        }),
        frameRate: 14,
      });
    }
    if (!this.anims.exists("hamster-jump-rise")) {
      this.anims.create({
        key: "hamster-jump-rise",
        frames: this.anims.generateFrameNumbers("hamsterJump", {
          start: 0,
          end: 3,
        }),
        frameRate: 10,
      });
    }
    if (!this.anims.exists("hamster-jump-fall")) {
      this.anims.create({
        key: "hamster-jump-fall",
        frames: this.anims.generateFrameNumbers("hamsterJump", {
          start: 4,
          end: 5,
        }),
        frameRate: 8,
      });
    }
    if (!this.anims.exists("robo-run-left")) {
      this.anims.create({
        key: "robo-run-left",
        frames: this.anims.generateFrameNumbers("roboLeftRun", {
          start: 0,
          end: 7,
        }),
        frameRate: 20,
        repeat: -1,
      });
    }
    if (!this.anims.exists("robo-run-right")) {
      this.anims.create({
        key: "robo-run-right",
        frames: this.anims.generateFrameNumbers("roboRightRun", {
          start: 0,
          end: 7,
        }),
        frameRate: 20,
        repeat: -1,
      });
    }
    if (!this.anims.exists("firegirl-idle")) {
      this.anims.create({
        key: "firegirl-idle",
        frames: this.anims.generateFrameNumbers("fireGirlIdle", {
          start: 0,
          end: 7,
        }),
        frameRate: 6,
        repeat: -1,
      });
    }
    if (!this.anims.exists("firegirl-run-left")) {
      this.anims.create({
        key: "firegirl-run-left",
        frames: this.anims.generateFrameNumbers("fireGirlRunLeft", {
          start: 0,
          end: 7,
        }),
        frameRate: 14,
        repeat: -1,
      });
    }
    if (!this.anims.exists("firegirl-run-right")) {
      this.anims.create({
        key: "firegirl-run-right",
        frames: this.anims.generateFrameNumbers("fireGirlRunRight", {
          start: 0,
          end: 7,
        }),
        frameRate: 14,
        repeat: -1,
      });
    }
    if (!this.anims.exists("firegirl-jump")) {
      this.anims.create({
        key: "firegirl-jump",
        frames: this.anims.generateFrameNumbers("fireGirlJump", {
          start: 0,
          end: 4,
        }),
        frameRate: 12,
      });
    }
    if (!this.anims.exists("firegirl-rise")) {
      this.anims.create({
        key: "firegirl-rise",
        frames: [{ key: "fireGirlJump", frame: 4 }],
        frameRate: 1,
      });
    }
    if (!this.anims.exists("firegirl-fall")) {
      this.anims.create({
        key: "firegirl-fall",
        frames: [{ key: "fireGirlJump", frame: 5 }],
        frameRate: 1,
      });
    }
    if (!this.anims.exists("firegirl-double-jump")) {
      this.anims.create({
        key: "firegirl-double-jump",
        frames: this.anims.generateFrameNumbers("fireGirlDoubleJump", {
          start: 0,
          end: 7,
        }),
        frameRate: 12,
        repeat: 0,
      });
    }
    this.hamsterIdleVisual = this.add
      .sprite(
        this.player.x,
        this.player.y + HAMSTER_IDLE_FEET_DY,
        "hamsterIdle",
        "idle-pose-0",
      )
      .setScale(HAMSTER_IDLE_SCALE) // one scale for every pose: the poses have different sizes, so no setDisplaySize
      .setVisible(false);
    this.tweens.add({
      targets: this.hamsterIdleVisual,
      scaleY: this.hamsterIdleVisual.scaleY * 1.015,
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.InOut",
    });
    this.hamsterJumpVisual = this.add
      .sprite(this.player.x, this.player.y, "hamsterJump", 0)
      .setDisplaySize(HAMSTER_IDLE_DISPLAY_WIDTH, HAMSTER_IDLE_DISPLAY_HEIGHT)
      .setVisible(false);
    this.roboVisual = this.add
      .sprite(this.player.x, this.player.y, "roboIdle", 0)
      .setVisible(false);
    this.roboView = ROBO_VIEW.idle;
    this.roboAnimKey = null;
    this.roboLandingUntil = 0;
    this.fireGirlVisual = this.add
      .sprite(this.player.x, this.player.y, "fireGirlIdle", 0)
      .setDisplaySize(FIREGIRL_DISPLAY_WIDTH, FIREGIRL_DISPLAY_HEIGHT)
      .setVisible(false);
    this.fireGirlAnimKey = null;
    this.fireGirlDoubleJumpPlaying = false;
    this.fireGirlVisual.on(
      Phaser.Animations.Events.ANIMATION_COMPLETE,
      this.onFireGirlAnimationComplete,
      this,
    );
    // Follow the body AFTER physics has moved it this frame (POST_UPDATE), so the picture never lags a frame behind.
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.syncRoboVisual, this);
    this.events.on(
      Phaser.Scenes.Events.POST_UPDATE,
      this.syncFireGirlVisual,
      this,
    );
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.events.off(
        Phaser.Scenes.Events.POST_UPDATE,
        this.syncRoboVisual,
        this,
      ),
    );
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.events.off(
        Phaser.Scenes.Events.POST_UPDATE,
        this.syncFireGirlVisual,
        this,
      ),
    );

    if (!this.anims.exists("idle")) {
      this.anims.create({
        key: "idle",
        frames: [{ key: "player", frame: 4 }],
        frameRate: 8,
      });
    }

    const selectedCharacter = localStorage.getItem("selectedCharacter");
    this.hamsterMode = selectedCharacter === "hamster";
    this.roboMode = selectedCharacter === "robo";
    this.fireGirlMode = selectedCharacter === "chibi-fire-girl";
    if (this.hamsterMode) {
      this.setPlayerAppearance(
        "hamsterRun",
        0,
        HAMSTER_DISPLAY_SIZE,
        HAMSTER_DISPLAY_SIZE,
        HAMSTER_FOOT_OFFSET,
      );
      this.playHamsterIdle();
    } else if (this.roboMode) {
      this.setPlayerAppearance(
        "roboIdle",
        0,
        ROBO_RUN_DISPLAY_WIDTH,
        ROBO_RUN_DISPLAY_HEIGHT,
      );
      this.playRoboIdle();
    } else if (this.fireGirlMode) {
      this.showFireGirl("firegirl-idle");
    } else {
      this.player.setVisible(true);
      this.setPlayerAppearance("player", 4, 32, 48);
      this.player.anims.play("idle", true);
    }

    // 👾 Enemies
    this.enemies = [];

    // [x, y, patrolLeft, patrolRight, speed, colour, kind?, easiestMode?]
    // easiestMode: the enemy only appears on that difficulty and harder ones (none = every difficulty)
    const MODE_RANK = { easy: 0, normal: 1, hard: 2 };
    const regularEnemies = levelData.enemies.filter(
      (e) => !e[7] || MODE_RANK[this.difficultyKey] >= MODE_RANK[e[7]],
    );
    const platformEnemies = (levelData.movingPlatformEnemies || []).flatMap(
      ([platformIndex, kind, color, speed]) => {
        const platform = this.movingPlatforms[platformIndex];
        if (!platform) return [];
        const height = kind === "robot" ? 34 : 28;
        const top = platform.body.y - platform.h / 2;
        return [
          [
            platform.body.x,
            top - height / 2,
            0,
            0,
            speed,
            color,
            kind,
            null,
            platformIndex,
          ],
        ];
      },
    );
    const enemyData = [...regularEnemies, ...platformEnemies];

    // What the enemies look like depends on the level (an enemy can also name its own kind, 7th value):
    //   🐟 fish  (Deep Sea): swim at their own height (no gravity) instead of walking
    //   🐍 snake (Night Owl): long and low, slithering along the ground
    //   🌋 lava  (Magma Falls): a crawling lump of molten rock
    //   🔥 demon (Magma Falls): a fire demon that floats at its own height
    //   🐸 frog  (Toxic Swamp): a mutant frog that hops along the mud
    //   🦟 bug   (Toxic Swamp): a poisonous insect that flies at its own height
    //   🦂 scorpion (Lost Sands): scuttles along the sand
    //   🏜️ sand  (Lost Sands): burrows under the sand (harmless) and bursts out again (dangerous)
    //   🗿 guard (Lost Civilization): a stone statue that wakes up and marches when you come close
    //   🐍 viper (Lost Civilization): a poisonous snake
    //   💀 skeleton (Haunted Grounds): a skeleton warrior with a rusty sword, rattling along the ground
    //   👻 ghost (Haunted Grounds): floats at its own height and keeps fading away (harmless) and back (dangerous)
    //   slime   (every other level)
    const levelKind =
      {
        sea: "fish",
        forest: "snake",
        volcano: "lava",
        swamp: "frog",
        desert: "scorpion",
        temple: "viper",
        graveyard: "skeleton",
      }[levelData.theme] || "slime";
    const HITBOX = {
      fish: [28, 20],
      snake: [34, 16],
      lava: [32, 20],
      demon: [26, 26],
      frog: [30, 22],
      bug: [24, 18],
      scorpion: [34, 18],
      sand: [28, 26],
      mutant: [32, 28],
      robot: [30, 34],
      guard: [30, 38],
      viper: [34, 16],
      skeleton: [24, 38],
      ghost: [26, 28],
      slime: [28, 28],
    };

    enemyData.forEach(
      ([x, y, left, right, speed, color, ownKind, , platformIndex], i) => {
        const kind = HITBOX[ownKind] ? ownKind : levelKind;
        const floats =
          kind === "fish" ||
          kind === "demon" ||
          kind === "bug" ||
          kind === "ghost";
        const movingPlatform = Number.isInteger(platformIndex)
          ? this.movingPlatforms[platformIndex]
          : null;
        const enemySpeed = scaleEnemySpeed(speed, this.difficulty.enemySpeed); // Easy slower, Hard faster
        // ⚡ a ready-made picture of this kind of enemy (see enemyTexture), not shapes redrawn every frame
        const gfx = this.add.image(
          x,
          kind === "slime" ? y - 16 : y,
          this.enemyTexture(kind, color),
        );

        const body = this.physics.add.image(x, y, null);
        body.setDisplaySize(HITBOX[kind][0], HITBOX[kind][1]);
        body.setVisible(false);
        body.setCollideWorldBounds(false);
        body.setImmovable(false);

        if (floats || movingPlatform) {
          body.body.setAllowGravity(false);
        } else {
          body.body.setGravityY(200);
          this.physics.add.collider(body, this.platforms);
        }

        // bobPhase: each one bobs (or slithers, or flickers) a little, out of step with the others
        const enemy = {
          body,
          gfx,
          left,
          right,
          speed: enemySpeed,
          color,
          kind,
          movingPlatform,
          platformOffsetX: movingPlatform ? x - movingPlatform.body.x : 0,
          platformDirection: 1,
          direction: 1,
          bobPhase: i * 1.7,
          nextHop: 800 + i * 300,
        };
        if (kind === "sand" || kind === "ghost") {
          // sand creatures and ghosts start out visible, on a staggered timer
          enemy.burrowed = false;
          enemy.nextSwitch = 1500 + i * 400;
        }
        if (kind === "ghost") gfx.setAlpha(0.92);
        body.enemyRef = enemy; // so hitEnemy can tell which enemy you touched
        this.enemies.push(enemy);
      },
    );

    this.physics.add.overlap(
      this.player,
      this.enemies.map((e) => e.body),
      this.hitEnemy,
      null,
      this,
    );

    // 🪙 Coins
    this.coins = this.physics.add.group();
    this.coinGraphics = [];

    const coinPositions = levelData.coins;
    this.totalCoins = coinPositions.length;

    coinPositions.forEach(([x, y]) => {
      let coin = this.coins.create(x, y, null);
      coin.setCircle(10);
      coin.setBounce(0.4);
      coin.setVisible(false);
      coin.setActive(true);

      // ⚡ every coin shares one picture, drawn the first time it is needed
      if (!this.textures.exists("coin_picture")) {
        const g = this.make.graphics({ x: 0, y: 0, add: false });
        g.fillStyle(0xffdd00, 1);
        g.fillCircle(11, 11, 10);
        g.fillStyle(0xffffff, 0.5);
        g.fillCircle(8, 8, 4);
        g.generateTexture("coin_picture", 22, 22);
        g.destroy();
      }
      let gfx = this.add.image(x, y, "coin_picture");
      coin.gfx = gfx;

      this.coinGraphics.push({ coin, gfx });
    });

    this.physics.add.collider(this.coins, this.platforms);
    this.physics.add.overlap(
      this.player,
      this.coins,
      this.collectCoin,
      null,
      this,
    );

    // 🌋 Lava pools, falling rocks and collapsing platforms (see src/utils/Hazards.js)
    if (volcanic) setupVolcanoHazards(this, levelData, this.difficultyKey);
    // ☣️ Toxic water, breaking planks and sinking rafts (see src/utils/Hazards.js)
    if (swampy) setupSwampHazards(this, levelData, this.difficultyKey);
    // ⏳ Quicksand and collapsing sandstone blocks (see src/utils/Hazards.js)
    if (desert) setupDesertHazards(this, levelData, this.difficultyKey);
    // ⚡ Electric traps, live cables and crumbling street ledges (see src/utils/Hazards.js)
    if (city)
      setupCityHazards(
        this,
        levelData,
        this.difficultyKey,
        this.movingPlatforms,
      );
    // 🏛️ Spike pits, spike traps, poisonous plants and falling stones (see src/utils/Hazards.js)
    if (temple) setupTempleHazards(this, levelData, this.difficultyKey);
    // 🪦 Illusion, vanishing and ghost platforms (see src/utils/Hazards.js)
    if (graveyard) setupGraveyardHazards(this, levelData, this.difficultyKey);

    // 🚩 Finish flag
    this.flag = this.add.graphics();
    this.flag.fillStyle(0xff0000);
    this.flag.fillRect(0, 0, 6, 60);
    this.flag.fillStyle(0xff4444);
    this.flag.fillTriangle(6, 0, 6, 25, 36, 12);
    const flagX = levelData.flagX;
    const flagGroundY = Math.max(
      ...levelData.platforms
        .filter(([px, , pw]) => flagX >= px && flagX <= px + pw)
        .map(([, py]) => py),
    );
    this.flag.x = flagX;
    this.flag.y = flagGroundY - 60;

    this.flagZone = this.physics.add.staticImage(
      flagX + 3,
      flagGroundY - 30,
      null,
    );
    this.flagZone.setDisplaySize(8, 60); // about as wide as the pole, so you have to really touch it
    this.flagZone.refreshBody();
    this.flagZone.setVisible(false);

    this.physics.add.overlap(
      this.player,
      this.flagZone,
      this.reachFlag,
      null,
      this,
    );

    // 🟢 Checkpoints: smaller green flags (only levels that define `checkpoints` get them)
    this.checkpoints = [];
    (levelData.checkpoints || []).forEach((cx) => {
      const groundY = Math.max(
        ...levelData.platforms
          .filter(([px, , pw]) => cx >= px && cx <= px + pw)
          .map(([, py]) => py),
      );
      if (!Number.isFinite(groundY)) return; // no ground under this x: skip it instead of floating in mid-air

      const poleH = 42; // the finish flag pole is 60px tall
      const gfx = this.add.graphics();
      gfx.x = cx;
      gfx.y = groundY - poleH;
      const draw = (active) => {
        gfx.clear();
        gfx.fillStyle(active ? 0x1faa3c : 0x2e6b34, 1); // pole
        gfx.fillRect(0, 0, 4, poleH);
        gfx.fillStyle(active ? 0x39ff6a : 0x3f9a4f, 1); // green pennant (dull until you touch it)
        gfx.fillTriangle(4, 0, 4, 17, 26, 8);
      };
      draw(false);

      const zone = this.physics.add.staticImage(
        cx + 2,
        groundY - poleH / 2,
        null,
      );
      zone.setDisplaySize(40, poleH);
      zone.refreshBody();
      zone.setVisible(false);

      const cp = {
        x: cx,
        groundY,
        gfx,
        draw,
        active: false,
        respawn: [cx, groundY - 60],
      };
      this.checkpoints.push(cp);
      this.physics.add.overlap(
        this.player,
        zone,
        () => this.activateCheckpoint(cp),
        null,
        this,
      );
    });

    // 📊 UI
    this.score = 0;

    this.scoreText = this.add
      .text(16, 16, "Score: 0", {
        fontSize: "24px",
        color: "#ffffff",
        stroke: "#000000",
        strokeThickness: 4,
      })
      .setScrollFactor(0);

    this.coinCountText = this.add
      .text(16, 46, `Coins: 0 / ${this.totalCoins}`, {
        fontSize: "20px",
        color: "#ffdd00",
        stroke: "#000000",
        strokeThickness: 4,
      })
      .setScrollFactor(0);

    // ❤️ Lives
    this.lives = this.difficulty.lives;
    this.livesText = this.add
      .text(16, 72, "Lives: " + "❤️".repeat(this.lives), {
        fontSize: "20px",
        color: "#ff4444",
        stroke: "#000000",
        strokeThickness: 4,
      })
      .setScrollFactor(0);

    this.invincible = false;

    this.progressBar = this.add.graphics().setScrollFactor(0);
    this.updateProgressBar();

    // ⏸ Pause button (top-right corner, however wide the screen is)
    const pauseBtn = this.add
      .text(this.cameras.main.width - 20, 16, "⏸", {
        fontSize: "28px",
        color: "#ffffff",
        stroke: "#000000",
        strokeThickness: 4,
      })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });

    pauseBtn.on("pointerover", () => pauseBtn.setAlpha(0.7));
    pauseBtn.on("pointerout", () => pauseBtn.setAlpha(1));
    pauseBtn.on("pointerdown", () => this.pauseGame());

    this.input.keyboard.on("keydown-P", () => this.pauseGame());
    this.input.keyboard.on("keydown-ESC", () => this.pauseGame());

    // ⏱️ TIMER — countdown length comes from the level
    this.timeLeft = levelData.timeLimit;
    const startMins = Math.floor(this.timeLeft / 60);
    const startSecs = String(this.timeLeft % 60).padStart(2, "0");
    this.timerX = this.cameras.main.width / 2; // centred, like the progress bar
    this.timerText = this.add
      .text(this.timerX, 16, `⏱ ${startMins}:${startSecs}`, {
        fontSize: "24px",
        color: "#ffffff",
        stroke: "#000000",
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0);

    this.time.addEvent({
      delay: 1000,
      callback: this.tickTimer,
      callbackScope: this,
      loop: true,
    });

    // 📱 Mobile controls
    this.mobileLeft = false;
    this.mobileRight = false;
    this.mobileJump = false;
    // Jump timing (see update()): last time a jump was requested / last time we stood on the ground
    this._jumpPressedAt = -Infinity;
    this._lastGroundedAt = -Infinity;
    this.jumpCount = 0;

    // Optional FPS counter: open the game with ?fps in the address bar to check phone performance
    if (new URLSearchParams(window.location.search).has("fps")) {
      const fpsText = this.add
        .text(this.cameras.main.width / 2, this.cameras.main.height - 6, "", {
          fontSize: "14px",
          color: "#ffff00",
          backgroundColor: "#000000aa",
        })
        .setOrigin(0.5, 1)
        .setScrollFactor(0)
        .setDepth(50);
      this.time.addEvent({
        delay: 500,
        loop: true,
        callback: () =>
          fpsText.setText(Math.round(this.game.loop.actualFps) + " FPS"),
      });
    }

    this.createMobileControls();
  }

  // 🟢 The player touched a checkpoint flag
  activateCheckpoint(cp) {
    if (cp.active) return;
    cp.active = true;
    cp.draw(true);

    // Only ever move the respawn point forward, never back
    if (cp.x > this.respawnPoint[0]) this.respawnPoint = cp.respawn;

    SoundManager.play("coin");

    // Little green sparkle burst
    for (let i = 0; i < 12; i++) {
      const spark = this.add.graphics();
      spark.fillStyle(0x39ff6a, 1);
      spark.fillRect(-3, -3, 6, 6);
      spark.x = cp.x + 12;
      spark.y = cp.groundY - 34;
      const angle = Math.random() * Math.PI * 2;
      const dist = 30 + Math.random() * 40;
      this.tweens.add({
        targets: spark,
        x: spark.x + Math.cos(angle) * dist,
        y: spark.y + Math.sin(angle) * dist - 20,
        alpha: 0,
        duration: 500,
        onComplete: () => spark.destroy(),
      });
    }

    const label = this.add
      .text(cp.x + 12, cp.groundY - 70, "Checkpoint!", {
        fontSize: "16px",
        color: "#39ff6a",
        fontStyle: "bold",
        stroke: "#000000",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(20);
    this.tweens.add({
      targets: label,
      y: label.y - 30,
      alpha: 0,
      duration: 1100,
      onComplete: () => label.destroy(),
    });
  }

  // ⏱️ Timer tick
  tickTimer() {
    if (this.gameOver || this.gameWon) return;
    this.timeLeft--;

    const mins = Math.floor(this.timeLeft / 60);
    const secs = this.timeLeft % 60;
    const pad = secs < 10 ? "0" : "";
    this.timerText.setText(`⏱ ${mins}:${pad}${secs}`);

    // Turn red when under 10 seconds
    if (this.timeLeft <= 10) {
      this.timerText.setColor("#ff4444");
      // Shake the timer text for urgency
      this.tweens.add({
        targets: this.timerText,
        x: this.timerX + 3,
        duration: 50,
        yoyo: true,
        repeat: 2,
        onComplete: () => (this.timerText.x = this.timerX),
      });
    }

    if (this.timeLeft <= 0) {
      this.triggerGameOver("time");
    }
  }

  // 📱 Touch controls: shown on phones/tablets only, hidden on laptops/desktops
  createMobileControls() {
    const camW = this.cameras.main.width;
    const camH = this.cameras.main.height;

    // The game is drawn at 800x450 and then scaled to fit the screen, so a fixed "64 game pixels"
    // can end up much smaller on a phone. displayScale = game pixels per real screen pixel, so we
    // size the buttons in REAL screen pixels (about 66px tall) to keep them thumb-friendly.
    const scaleY = (this.scale.displayScale && this.scale.displayScale.y) || 1;
    const btnH = Math.min(Math.max(Math.round(66 * scaleY), 76), 104);
    const sideW = Math.round(btnH * 1.15); // ◀ ▶ a bit wider than tall
    const jumpW = Math.round(btnH * 1.5); // ▲ the widest: it is the button pressed most
    const margin = 16;
    const gap = 14;
    const y = camH - margin - btnH;

    this._btnRects = {
      left: { x: margin, y, w: sideW, h: btnH },
      right: { x: margin + sideW + gap, y, w: sideW, h: btnH },
      jump: { x: camW - margin - jumpW, y, w: jumpW, h: btnH },
    };

    // Draw the buttons (purely visual: touches are handled below)
    this._mobileUi = [];
    this._btnGfx = {};
    this._btnPressed = { left: false, right: false, jump: false };
    const labels = { left: "◀", right: "▶", jump: "▲" };

    for (const name of Object.keys(this._btnRects)) {
      const r = this._btnRects[name];
      const g = this.add.graphics().setScrollFactor(0).setDepth(10);
      const draw = (pressed) => {
        g.clear();
        g.fillStyle(pressed ? 0xffffff : 0x000000, pressed ? 0.35 : 0.45);
        g.fillRoundedRect(r.x, r.y, r.w, r.h, 16);
        g.lineStyle(3, 0xffffff, pressed ? 1 : 0.7);
        g.strokeRoundedRect(r.x, r.y, r.w, r.h, 16);
      };
      draw(false);
      const text = this.add
        .text(r.x + r.w / 2, r.y + r.h / 2, labels[name], {
          fontSize: Math.round(btnH * 0.42) + "px",
          color: "#ffffff",
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(11);
      this._btnGfx[name] = { draw };
      this._mobileUi.push(g, text);
    }

    // Which button is each finger on? (one finger = at most one button; the nearest wins)
    // The touch area is a little bigger than the drawn button so a slightly-off tap still counts.
    const padX = 12,
      padY = 22;
    const pickButton = (px, py) => {
      let best = null,
        bestDist = Infinity;
      for (const [name, r] of Object.entries(this._btnRects)) {
        if (
          px >= r.x - padX &&
          px <= r.x + r.w + padX &&
          py >= r.y - padY &&
          py <= r.y + r.h + padY
        ) {
          const d = Math.hypot(px - (r.x + r.w / 2), py - (r.y + r.h / 2));
          if (d < bestDist) {
            bestDist = d;
            best = name;
          }
        }
      }
      return best;
    };

    this._pointerButton = {}; // pointer id -> "left" | "right" | "jump" | null

    // Only redraw a button when its pressed state really changes (redrawing on every
    // finger movement was wasting time on phones)
    const refresh = () => {
      const down = new Set(Object.values(this._pointerButton).filter(Boolean));
      this.mobileLeft = down.has("left");
      this.mobileRight = down.has("right");
      this.mobileJump = down.has("jump");
      for (const name of Object.keys(this._btnRects)) {
        const pressed = down.has(name);
        if (pressed !== this._btnPressed[name]) {
          this._btnPressed[name] = pressed;
          this._btnGfx[name].draw(pressed);
        }
      }
    };
    this._refreshMobileButtons = refresh;

    this.input.on("pointerdown", (ptr) => {
      if (!this._controlsVisible) {
        if (!ptr.wasTouch) return; // a mouse click on a laptop: ignore
        this.setControlsVisible(true); // first real touch on a hybrid device: show the buttons
      }
      const name = pickButton(ptr.x, ptr.y);
      this._pointerButton[ptr.id] = name;
      // Remember the jump tap right now (not just while update() polls),
      // so even a very quick tap can never be missed
      if (name === "jump") this._jumpPressedAt = performance.now();
      refresh();
    });

    this.input.on("pointermove", (ptr) => {
      if (!this._controlsVisible || !(ptr.id in this._pointerButton)) return;
      const name = pickButton(ptr.x, ptr.y);
      if (name !== this._pointerButton[ptr.id]) {
        if (name === "jump") this._jumpPressedAt = performance.now(); // sliding onto jump counts as a press
        this._pointerButton[ptr.id] = name;
        refresh();
      }
    });

    const release = (ptr) => {
      if (ptr.id in this._pointerButton) {
        delete this._pointerButton[ptr.id];
        refresh();
      }
    };
    this.input.on("pointerup", release);
    this.input.on("pointerupoutside", release);

    // Never leave a button "stuck" if the finger leaves the screen or the game is paused/resumed
    const releaseAll = () => {
      this._pointerButton = {};
      refresh();
    };
    this.input.on("gameout", releaseAll);
    this.events.on("resume", releaseAll);

    // Show only on touch devices. "(pointer: coarse)" means the main pointer is a finger.
    const device = this.sys.game.device;
    const coarsePointer =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    const touchOnly = device.input.touch && !device.os.desktop;
    this.setControlsVisible(Boolean(coarsePointer || touchOnly));

    // A hybrid laptop with a touchscreen: using the keyboard hides the buttons again
    if (this.input.keyboard) {
      this.input.keyboard.on("keydown", () => {
        if (this._controlsVisible) this.setControlsVisible(false);
      });
    }
  }

  setControlsVisible(visible) {
    this._controlsVisible = visible;
    this._mobileUi.forEach((obj) => obj.setVisible(visible));
    if (!visible) {
      this._pointerButton = {};
      this._refreshMobileButtons();
    }
  }

  // ⚡ Returns the name of a picture of this enemy, drawing it the first time it is asked for.
  // Every enemy of the same kind and colour then shares that one picture, which is far cheaper
  // than rebuilding each enemy from shapes on every frame.
  // variant: sand creatures (true = burrowed), stone guards (true = asleep), skeletons (walk pose 0-7)
  enemyTexture(kind, color, variant = false) {
    const key = `enemy_${kind}_${color}_${Number(variant) || 0}`;
    if (!this.textures.exists(key)) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      // The drawings are centred on (0, 0), so shift everything to the middle of the picture first.
      // (The draw methods start with clear(), which would undo the shift, so clear() is switched off here.)
      g.translateCanvas(ENEMY_PICTURE_SIZE / 2, ENEMY_PICTURE_SIZE / 2);
      g.clear = () => g;
      this[ENEMY_DRAW[kind]](g, color, variant);
      g.generateTexture(key, ENEMY_PICTURE_SIZE, ENEMY_PICTURE_SIZE);
      g.destroy();
    }
    return key;
  }

  // 🎨 Draw slime enemy shape
  drawEnemy(gfx, color) {
    gfx.clear();
    gfx.fillStyle(color, 1);
    gfx.fillEllipse(0, 0, 30, 22);
    gfx.fillStyle(color, 1);
    gfx.fillEllipse(-4, -10, 12, 14);
    gfx.fillEllipse(4, -10, 12, 14);
    gfx.fillStyle(0xffffff, 1);
    gfx.fillCircle(-6, -2, 5);
    gfx.fillCircle(6, -2, 5);
    gfx.fillStyle(0x000000, 1);
    gfx.fillCircle(-5, -2, 3);
    gfx.fillCircle(7, -2, 3);
  }

  drawMutatedCreature(gfx, color) {
    gfx.clear();
    const shadow = Phaser.Display.Color.IntegerToColor(color).darken(25).color;
    gfx.fillStyle(shadow, 1);
    gfx.fillEllipse(0, 9, 32, 8);
    gfx.fillStyle(color, 1);
    gfx.fillEllipse(-1, 1, 29, 22);
    gfx.fillCircle(-8, -8, 8);
    gfx.fillCircle(3, -11, 9);
    gfx.fillCircle(10, -5, 6);
    gfx.fillStyle(0xd7ff78, 1);
    gfx.fillCircle(-5, -6, 2.5);
    gfx.fillCircle(5, -9, 2.5);
    gfx.fillCircle(11, -3, 2);
    gfx.fillStyle(0x17121f, 1);
    gfx.fillCircle(-4, -6, 1);
    gfx.fillCircle(6, -9, 1);
    gfx.fillCircle(12, -3, 0.8);
    gfx.lineStyle(2, shadow, 1);
    gfx.lineBetween(-9, 7, -16, 13);
    gfx.lineBetween(8, 7, 15, 13);
  }

  drawRobotGuard(gfx, color) {
    gfx.clear();
    const dark = Phaser.Display.Color.IntegerToColor(color).darken(30).color;
    gfx.fillStyle(dark, 1);
    gfx.fillRoundedRect(-13, -2, 26, 22, 4);
    gfx.fillStyle(color, 1);
    gfx.fillRoundedRect(-11, -16, 22, 17, 4);
    gfx.fillStyle(0x202a36, 1);
    gfx.fillRoundedRect(-8, -12, 16, 7, 2);
    gfx.fillStyle(0xff4a5e, 1);
    gfx.fillRect(-6, -10, 4, 2);
    gfx.fillRect(2, -10, 4, 2);
    gfx.fillStyle(0xa6c8df, 1);
    gfx.fillRect(-8, 2, 16, 3);
    gfx.fillStyle(dark, 1);
    gfx.fillRect(-15, 1, 4, 13);
    gfx.fillRect(11, 1, 4, 13);
    gfx.fillRoundedRect(-10, 17, 7, 5, 2);
    gfx.fillRoundedRect(3, 17, 7, 5, 2);
    gfx.fillStyle(0x3de0ff, 1);
    gfx.fillCircle(0, 9, 2);
  }

  // 💀 Draw a skeleton warrior facing right, with glowing purple eyes and a rusty sword
  // pose (0-7) is one of 8 moments in a full stride (two steps). Pose 0 is the original drawing:
  // front foot forward, back foot behind. See SKELETON_POSES and moveWorld() for how it is used.
  drawSkeleton(gfx, color, pose = 0) {
    gfx.clear();
    const shade = Phaser.Display.Color.IntegerToColor(color).darken(25).color;
    const t = (pose / SKELETON_POSES) * Math.PI * 2; // where we are in the stride
    const swing = Math.cos(t),
      forward = -Math.sin(t); // swing: leg position; forward > 0 = front leg moving forward
    // Each leg: hip -> knee -> foot. The leg that is swinging forward lifts its foot and bends its knee.
    const leg = (hipX, footX, lift, lineColor) => {
      const footY = 19 - lift;
      const kneeX = (hipX + footX) / 2 + 1.5 + lift * 0.6,
        kneeY = 13 - lift * 0.5; // knees bend forward
      gfx.lineStyle(3, lineColor, 1);
      gfx.lineBetween(hipX, 7, kneeX, kneeY);
      gfx.lineBetween(kneeX, kneeY, footX, footY);
      gfx.fillStyle(lineColor, 1);
      gfx.fillEllipse(footX + (footX < 0 ? -1 : 1), footY, 6, 3); // foot
    };
    leg(-3, -6 * swing, Math.max(0, -forward) * 4, shade); // back leg (a shade darker, it is further away)
    leg(3, 6 * swing, Math.max(0, forward) * 4, color); // front leg
    gfx.fillStyle(color, 1);
    gfx.fillRoundedRect(-6, 3, 12, 5, 2); // hips
    gfx.lineStyle(2.5, color, 1);
    gfx.lineBetween(0, -6, 0, 4); // spine
    gfx.lineStyle(2, color, 1); // ribs
    [-4, -1, 2].forEach((y) => gfx.lineBetween(-6, y, 6, y));
    // Arms swing the opposite way to the legs: the back arm swings wide, the sword arm only a little
    const backHandX = -7 - 3 * swing,
      backHandY = 4 - Math.abs(swing) * 0.5;
    gfx.lineStyle(2, shade, 1);
    gfx.lineBetween(-7, -5, -8.5 - 1.5 * swing, -0.5); // back arm: upper arm, then forearm
    gfx.lineBetween(-8.5 - 1.5 * swing, -0.5, backHandX, backHandY);
    const handX = 9 + 2 * swing,
      handY = 1 - (1 - Math.abs(swing)) * 1; // sword hand
    const sx = handX - 11,
      sy = handY - 1; // move the sword along with the hand
    gfx.lineStyle(2.5, color, 1);
    gfx.lineBetween(6, -5, handX, handY); // sword arm
    gfx.lineStyle(2.5, 0x8a8f9e, 1); // the rusty sword
    gfx.lineBetween(12 + sx, 1 + sy, 23 + sx, -13 + sy);
    gfx.lineStyle(1.2, 0xb46a3a, 1);
    gfx.lineBetween(15 + sx, -3 + sy, 19 + sx, -8 + sy);
    gfx.lineStyle(2.5, 0x5a4a3a, 1);
    gfx.lineBetween(9 + sx, -2 + sy, 15 + sx, 4 + sy); // hilt
    gfx.fillStyle(color, 1); // skull
    gfx.fillCircle(1, -12, 7.5);
    gfx.fillRoundedRect(-2, -8, 9, 5, 2); // jaw
    gfx.fillStyle(0x1a1a2e, 1);
    gfx.fillCircle(-1, -13, 2.4); // eye sockets
    gfx.fillCircle(5, -13, 2.4);
    gfx.fillRect(0, -7, 1, 2);
    gfx.fillRect(3, -7, 1, 2); // teeth gaps
    gfx.fillStyle(0xc8a8ff, 1); // a purple glow in each eye
    gfx.fillCircle(-1, -13, 1);
    gfx.fillCircle(5, -13, 1);
    gfx.fillStyle(0x5a4a7a, 1); // a tattered helmet
    gfx.fillRect(-6, -20, 14, 3);
    gfx.fillTriangle(-6, -20, 8, -20, 1, -24);
  }

  // 👻 Draw a floating ghost facing right: a soft glow, a wavy tail, hollow eyes and an open mouth
  drawGhost(gfx, color) {
    gfx.clear();
    gfx.fillStyle(0xa07ae0, 0.18); // purple glow around it
    gfx.fillCircle(0, -2, 22);
    gfx.fillStyle(0xa07ae0, 0.18);
    gfx.fillCircle(0, -2, 17);
    gfx.fillStyle(color, 0.95);
    gfx.fillCircle(0, -5, 13); // head
    gfx.fillRect(-13, -5, 26, 13); // body
    gfx.fillTriangle(-13, 8, -6, 8, -10, 16); // wavy tail
    gfx.fillTriangle(-6, 8, 2, 8, -2, 15);
    gfx.fillTriangle(2, 8, 13, 8, 9, 17);
    gfx.fillStyle(0xffffff, 0.35); // a pale shine
    gfx.fillEllipse(-5, -11, 7, 4);
    gfx.fillStyle(0x16142a, 1);
    gfx.fillEllipse(0, -5, 5, 7); // eyes
    gfx.fillEllipse(8, -5, 5, 7);
    gfx.fillEllipse(5, 3, 5, 6); // mouth
  }

  // 🗿 Draw a stone temple guard. asleep = true draws it as a lifeless statue (dark eyes);
  // awake, its eyes and the mark on its chest glow gold.
  drawStoneGuard(gfx, color, asleep = false) {
    gfx.clear();
    const stone = Phaser.Display.Color.IntegerToColor(color);
    const dark = stone.clone().darken(30).color;
    const light = stone.clone().lighten(18).color;
    gfx.fillStyle(dark, 1); // legs
    gfx.fillRect(-11, 9, 9, 10);
    gfx.fillRect(2, 9, 9, 10);
    gfx.fillRect(-18, -6, 5, 15); // arms
    gfx.fillRect(13, -6, 5, 15);
    gfx.fillStyle(color, 1); // body
    gfx.fillRoundedRect(-14, -8, 28, 19, 3);
    gfx.fillStyle(light, 1); // head
    gfx.fillRoundedRect(-11, -20, 22, 14, 3);
    gfx.fillStyle(0xd9ac3c, 1); // gold headdress
    gfx.fillRect(-12, -22, 24, 4);
    gfx.fillTriangle(-4, -22, 4, -22, 0, -27);
    if (!asleep) {
      // a glow around the eyes when awake
      gfx.fillStyle(0xffd23f, 0.35);
      gfx.fillRect(-9, -17, 9, 7);
      gfx.fillRect(0, -17, 9, 7);
    }
    gfx.fillStyle(asleep ? 0x2a2218 : 0xffe680, 1); // eyes
    gfx.fillRect(-7, -15, 5, 3);
    gfx.fillRect(2, -15, 5, 3);
    gfx.fillStyle(dark, 1); // carved mouth
    gfx.fillRect(-5, -10, 10, 2);
    gfx.fillStyle(asleep ? 0x8a7030 : 0xf2d070, 1); // the mark on its chest
    gfx.fillRect(-4, -1, 8, 2);
    gfx.fillRect(-1, -4, 2, 8);
    gfx.fillStyle(0x3f7a2e, 1); // moss
    gfx.fillCircle(-10, -7, 3);
    gfx.fillCircle(9, 7, 2.5);
    gfx.lineStyle(1, dark, 1); // a crack
    gfx.lineBetween(6, -8, 9, -2);
    gfx.lineBetween(9, -2, 7, 3);
  }

  // 🐍 Draw a poisonous snake: the Night Owl snake, plus purple warning diamonds, fangs and a drop of venom
  drawViper(gfx, color) {
    this.drawSnake(gfx, color);
    gfx.fillStyle(0x8a3ab8, 1);
    [
      [-9, 2],
      [1, 1],
      [10, 0],
    ].forEach(([x, y]) => {
      gfx.fillTriangle(x - 3, y, x + 3, y, x, y - 3);
      gfx.fillTriangle(x - 3, y, x + 3, y, x, y + 3);
    });
    gfx.fillStyle(0xffffff, 1);
    gfx.fillTriangle(20, 5, 22, 5, 21, 8.5);
    gfx.fillStyle(0xc8ff5a, 1);
    gfx.fillCircle(21, 10.5, 1.4);
  }

  // 🐟 Draw a small fish facing right (it is flipped when it swims left)
  drawFish(gfx, color) {
    gfx.clear();
    gfx.fillStyle(color, 1);
    gfx.fillTriangle(-10, 0, -20, -9, -20, 9); // tail
    gfx.fillEllipse(0, 0, 28, 18); // body
    gfx.fillTriangle(-4, -7, 6, -7, -2, -14); // top fin
    gfx.fillStyle(0xffffff, 0.35);
    gfx.fillEllipse(1, 3, 16, 6); // lighter belly
    gfx.fillStyle(0x000000, 0.25);
    gfx.fillRect(-3, -8, 3, 16); // stripe
    gfx.fillStyle(0xffffff, 1);
    gfx.fillCircle(7, -2, 4); // eye
    gfx.fillStyle(0x000000, 1);
    gfx.fillCircle(8, -2, 2);
  }

  // 🦂 Draw a scorpion facing right: segmented body, pincers held forward, legs, and a tail curled up
  // over its back with a dark stinger. Its feet sit on the bottom of its hitbox (y = +9).
  drawScorpion(gfx, color) {
    gfx.clear();
    const dark = Phaser.Display.Color.IntegerToColor(color).darken(25).color;
    gfx.lineStyle(1.5, dark, 1); // legs
    for (let k = 0; k < 4; k++) {
      const lx = -8 + k * 5;
      gfx.lineBetween(lx, 2, lx - 4, 9);
      gfx.lineBetween(lx + 1, 2, lx + 4, 9);
    }
    gfx.fillStyle(color, 1); // body segments
    gfx.fillEllipse(-2, 2, 26, 11);
    gfx.fillStyle(dark, 1);
    [-9, -4, 1, 6].forEach((sx) => gfx.fillRect(sx, -2, 1.2, 8));
    gfx.fillStyle(color, 1); // head
    gfx.fillEllipse(11, 3, 10, 8);
    gfx.lineStyle(2.4, color, 1); // arms and pincers
    gfx.lineBetween(13, 2, 19, -2);
    gfx.lineBetween(13, 5, 19, 7);
    gfx.fillStyle(dark, 1);
    gfx.fillTriangle(18, -5, 23, -3, 18, 0);
    gfx.fillTriangle(18, 4, 23, 7, 18, 9);
    gfx.fillStyle(color, 1); // tail curling up and forward
    [
      [-14, 0, 4],
      [-17, -5, 3.8],
      [-17, -11, 3.6],
      [-13, -16, 3.4],
      [-7, -18, 3.2],
    ].forEach(([tx, ty, r]) => gfx.fillCircle(tx, ty, r));
    gfx.fillStyle(0x2a1408, 1); // stinger
    gfx.fillTriangle(-4, -20, -2, -14, 1, -18);
    gfx.fillStyle(0xfff2c0, 0.9);
    gfx.fillCircle(-2, -17, 0.9);
    gfx.fillStyle(0x1a0a04, 1); // eyes
    gfx.fillCircle(13, 1, 1.2);
  }

  // 🏜️ Draw a sand creature facing right. Out of the sand: a lumpy body of sand and stones with glowing
  // amber eyes and little arms. Burrowed: just a moving mound with its eyes peeking out (harmless).
  // Its bottom sits on the bottom of its hitbox (y = +13).
  drawSandCreature(gfx, color, burrowed = false) {
    gfx.clear();
    const dark = Phaser.Display.Color.IntegerToColor(color).darken(20).color;
    if (burrowed) {
      gfx.fillStyle(dark, 1);
      gfx.fillEllipse(0, 11, 32, 8);
      gfx.fillStyle(color, 1);
      gfx.fillEllipse(0, 9, 26, 7);
      gfx.fillStyle(0xffb030, 0.8);
      gfx.fillCircle(3, 7, 1.4);
      gfx.fillCircle(8, 7, 1.4);
      return;
    }
    gfx.fillStyle(dark, 1); // base spreading into the ground
    gfx.fillEllipse(0, 11, 30, 6);
    gfx.fillStyle(color, 1); // lumpy body
    gfx.fillCircle(0, 4, 11);
    gfx.fillCircle(-2, -6, 8);
    gfx.fillCircle(3, -11, 5.5);
    gfx.fillStyle(dark, 1); // shaded side and stones
    gfx.fillEllipse(-6, 6, 7, 10);
    gfx.fillStyle(0x8a6a4a, 1);
    gfx.fillCircle(-4, 0, 2);
    gfx.fillCircle(5, 8, 1.6);
    gfx.fillStyle(color, 1); // arms
    gfx.fillEllipse(-11, 2, 6, 10);
    gfx.fillEllipse(12, 0, 6, 10);
    gfx.fillStyle(0x3a1e0a, 1); // eye sockets
    gfx.fillEllipse(2, -6, 6, 4);
    gfx.fillEllipse(8, -6, 5, 4);
    gfx.fillStyle(0xffb030, 1); // glowing eyes
    gfx.fillCircle(2.5, -6, 1.6);
    gfx.fillCircle(8, -6, 1.4);
    gfx.fillStyle(0x3a1e0a, 1); // mouth
    gfx.fillEllipse(5, 0, 6, 2.5);
  }

  // A burst of sand when a sand creature dives in or bursts out
  sandBurst(x, y) {
    for (let i = 0; i < 8; i++) {
      const grain = this.add.circle(
        x + (Math.random() - 0.5) * 16,
        y,
        1.5 + Math.random() * 2,
        i % 2 ? 0xe8b870 : 0xc8944e,
      );
      this.tweens.add({
        targets: grain,
        x: grain.x + (Math.random() - 0.5) * 40,
        y: y - 10 - Math.random() * 22,
        alpha: 0,
        duration: 420,
        ease: "Quad.Out",
        onComplete: () => grain.destroy(),
      });
    }
  }

  // 🐸 Draw a mutant frog facing right: warty green body with purple blotches, one huge bulging eye,
  // and toxic drool. Its feet sit on the bottom of its hitbox (y = +11).
  drawMutantFrog(gfx, color) {
    gfx.clear();
    gfx.fillStyle(0x3a5a12, 1); // back legs, folded
    gfx.fillEllipse(-11, 6, 14, 10);
    gfx.fillEllipse(-14, 10, 12, 3);
    gfx.fillStyle(color, 1); // body
    gfx.fillEllipse(0, 2, 30, 18);
    gfx.fillStyle(0x4a7a1a, 1); // darker back
    gfx.fillEllipse(-3, -2, 22, 9);
    gfx.fillStyle(0xe8f5b0, 1); // pale belly
    gfx.fillEllipse(4, 7, 18, 6);
    gfx.fillStyle(0x8a4aa8, 0.9); // mutant blotches
    gfx.fillCircle(-7, -1, 2.6);
    gfx.fillCircle(0, -3, 1.8);
    gfx.fillStyle(0xc8ff4a, 1); // warts
    [
      [-11, 2],
      [-4, 3],
      [-9, -4],
      [2, 0],
    ].forEach(([wx, wy]) => gfx.fillCircle(wx, wy, 1.2));
    gfx.fillStyle(color, 1); // front leg
    gfx.fillRect(8, 6, 4, 5);
    gfx.fillEllipse(11, 11, 8, 3);
    gfx.fillStyle(color, 1); // eye bumps: one normal, one huge
    gfx.fillCircle(5, -7, 4.5);
    gfx.fillCircle(11, -8, 6.5);
    gfx.fillStyle(0xfff27a, 1);
    gfx.fillCircle(5, -7.5, 3);
    gfx.fillCircle(11, -8.5, 5);
    gfx.fillStyle(0x1a1a0a, 1); // slit pupils
    gfx.fillRect(4.5, -9.5, 1.4, 4);
    gfx.fillRect(11.5, -12, 2, 7);
    gfx.lineStyle(1.2, 0x2a3a0e, 1); // mouth
    gfx.lineBetween(6, 1, 15, -1);
    gfx.fillStyle(0xb4ff2a, 1); // toxic drool
    gfx.fillCircle(13, 2, 1.6);
    gfx.fillRect(12.4, 2, 1.2, 4);
  }

  // 🦟 Draw a poisonous insect facing right: striped abdomen with a stinger, glowing red eyes and
  // see-through wings
  drawToxicBug(gfx, color) {
    gfx.clear();
    gfx.fillStyle(0xeaffd0, 0.45); // wings
    gfx.fillEllipse(-4, -9, 16, 9);
    gfx.fillEllipse(3, -10, 12, 8);
    gfx.lineStyle(1, 0xeaffd0, 0.7);
    gfx.strokeEllipse(-4, -9, 16, 9);
    gfx.fillStyle(0x2a1a0a, 1); // abdomen
    gfx.fillEllipse(-6, 2, 16, 10);
    gfx.fillStyle(color, 1); // glowing stripes
    gfx.fillRect(-10, -2, 2.4, 8);
    gfx.fillRect(-6, -3, 2.4, 10);
    gfx.fillRect(-2, -2, 2.4, 8);
    gfx.fillStyle(0x2a1a0a, 1);
    gfx.fillTriangle(-14, 1, -14, 4, -19, 3); // stinger
    gfx.fillCircle(4, 0, 4.5); // thorax
    gfx.fillCircle(9, -1, 3.6); // head
    gfx.fillStyle(0xff3b3b, 1); // red eyes
    gfx.fillCircle(10.5, -2, 1.6);
    gfx.lineStyle(1, 0x2a1a0a, 1); // antennae and legs
    gfx.lineBetween(10, -4, 14, -9);
    gfx.lineBetween(11, -3, 16, -6);
    gfx.lineBetween(2, 4, 0, 8);
    gfx.lineBetween(5, 4, 5, 8);
  }

  // 🔥 Draw a small fire demon facing right: a flame-shaped body, dark horns and glowing eyes
  drawFireDemon(gfx, color) {
    gfx.clear();
    gfx.fillStyle(color, 0.35); // heat glow
    gfx.fillCircle(0, 2, 17);
    gfx.fillStyle(color, 1); // outer flame
    gfx.fillCircle(0, 5, 11);
    gfx.fillTriangle(-11, 3, 11, 3, 2, -21);
    gfx.fillTriangle(-12, 4, -4, -2, -15, -11);
    gfx.fillTriangle(12, 4, 4, -2, 14, -9);
    gfx.fillStyle(0xffd060, 1); // hot core
    gfx.fillCircle(0, 7, 6.5);
    gfx.fillTriangle(-6, 6, 6, 6, 1, -8);
    gfx.fillStyle(0x3a0a06, 1); // horns
    gfx.fillTriangle(-8, -5, -3, -6, -11, -15);
    gfx.fillTriangle(8, -5, 3, -6, 11, -15);
    gfx.fillStyle(0x2a0806, 1); // face
    gfx.fillEllipse(2, 3, 15, 9);
    gfx.fillStyle(0xfff2a0, 1); // glowing eyes, slanted
    gfx.fillTriangle(-3, 1, 1, 2, -2, 4);
    gfx.fillTriangle(4, 2, 8, 1, 6, 4);
    gfx.lineStyle(1.2, 0xff8a1a, 1); // grin
    gfx.lineBetween(-1, 6, 6, 6);
  }

  // 🌋 Draw a lava creature facing right: a lump of dark crust over molten rock, with glowing cracks.
  // Its bottom sits on the bottom of its hitbox (y = +10).
  drawLavaCreature(gfx, color) {
    gfx.clear();
    gfx.fillStyle(color, 0.3); // heat glow
    gfx.fillEllipse(0, 2, 44, 30);
    gfx.fillStyle(color, 1); // molten body
    gfx.fillEllipse(0, 1, 34, 20);
    gfx.fillRect(-17, 1, 34, 9);
    gfx.fillStyle(0x2a1410, 1); // crust plates
    gfx.fillEllipse(-6, -4, 16, 10);
    gfx.fillEllipse(7, -3, 14, 9);
    gfx.fillEllipse(-12, 4, 9, 7);
    gfx.fillEllipse(13, 5, 8, 6);
    gfx.lineStyle(1.5, 0xffd060, 1); // glowing cracks between plates
    gfx.lineBetween(0, -8, 1, 2);
    gfx.lineBetween(-8, 1, -15, 3);
    gfx.fillStyle(color, 1); // drips at the bottom
    gfx.fillCircle(-10, 10, 2.5);
    gfx.fillCircle(4, 10, 2);
    gfx.fillStyle(0xfff2a0, 1); // eyes
    gfx.fillCircle(6, 1, 3);
    gfx.fillCircle(13, 1, 2.6);
    gfx.fillStyle(0x2a0806, 1);
    gfx.fillCircle(7, 1, 1.4);
    gfx.fillCircle(14, 1, 1.2);
  }

  // 🐍 Draw a small snake facing right (it is flipped when it slithers left).
  // It is drawn so its belly rests on the bottom of its hitbox (y = +8).
  drawSnake(gfx, color) {
    gfx.clear();
    // Wavy body: overlapping circles that get thinner towards the tail
    for (let i = 0; i < 7; i++) {
      const x = -20 + i * 5;
      const r = 3 + i * 0.45;
      gfx.fillStyle(color, 1);
      gfx.fillCircle(x, 8 - r + Math.sin(i * 1.4) * 2, r);
    }
    // Head
    gfx.fillStyle(color, 1);
    gfx.fillEllipse(17, 2, 13, 10);
    // Darker stripes along the back
    gfx.fillStyle(0x000000, 0.25);
    gfx.fillCircle(-9, 3, 2);
    gfx.fillCircle(1, 2, 2.4);
    gfx.fillCircle(10, 1, 2.4);
    // Eye (with a little glow, so it shows in the dark) and flicking tongue
    gfx.fillStyle(0xfff3a0, 1);
    gfx.fillCircle(19, -1, 2.4);
    gfx.fillStyle(0x000000, 1);
    gfx.fillRect(19, -2.5, 1, 3);
    gfx.lineStyle(1.5, 0xff3b3b, 1);
    gfx.lineBetween(23, 3, 28, 3);
    gfx.lineBetween(28, 3, 30, 1);
    gfx.lineBetween(28, 3, 30, 5);
  }

  updateProgressBar() {
    const left = this.cameras.main.width / 2 - 200; // 400px bar, centred on screen
    this.progressBar.clear();
    this.progressBar.fillStyle(0x000000, 0.5);
    this.progressBar.fillRect(left, 20, 400, 12);
    const progress = this.player ? this.player.x / this.worldWidth : 0;
    this.progressBar.fillStyle(0x00ff88, 1);
    this.progressBar.fillRect(left, 20, 400 * progress, 12);
    this.progressBar.lineStyle(2, 0xffffff, 1);
    this.progressBar.strokeRect(left, 20, 400, 12);
  }

  setPlayerAppearance(
    texture,
    frame,
    displayWidth,
    displayHeight,
    footOffset = 0,
  ) {
    const bodyBottom = this.player.body.bottom;
    this.player.setTexture(texture, frame);
    this.player.setDisplaySize(displayWidth, displayHeight);

    const scaleX = Math.abs(this.player.scaleX);
    const scaleY = Math.abs(this.player.scaleY);
    this.player.body.setSize(32 / scaleX, 48 / scaleY, true);
    if (footOffset) {
      this.player.body.setOffset(
        this.player.body.offset.x,
        this.player.body.offset.y - footOffset / scaleY,
      );
    }
    this.player.body.updateFromGameObject();
    this.player.y += bodyBottom - this.player.body.bottom;
    this.player.body.updateFromGameObject();
  }

  playHamsterRun() {
    this.hideRoboVisual();
    if (this.hamsterIdleVisual.visible) {
      this.hamsterIdleVisual.anims.stop();
    }
    this.hamsterIdleVisual.setVisible(false);
    this.hamsterJumpVisual.anims.stop();
    this.hamsterJumpVisual.setVisible(false);
    this.player.setVisible(true);

    if (
      this.player.anims.isPlaying &&
      this.player.anims.currentAnim?.key === "hamster-run"
    ) {
      return;
    }

    this.player.anims.stop();
    this.player.anims.play("hamster-run");
  }

  // Register each idle pose as a named frame, cut around the artwork, with its pivot at the paws.
  setupHamsterIdleFrames() {
    const texture = this.textures.get("hamsterIdle");
    HAMSTER_IDLE_POSES.forEach(([x, y, w, h, footX, footY], i) => {
      const name = `idle-pose-${i}`;
      if (texture.has(name)) return;
      const frame = texture.add(name, 0, x, y, w, h);
      frame.customPivot = true;
      frame.pivotX = (footX - x) / w;
      frame.pivotY = (footY - y) / h;
    });
  }

  playHamsterIdle() {
    this.hideRoboVisual();
    this.player.anims.stop();
    this.hamsterJumpVisual.anims.stop();
    this.hamsterJumpVisual.setVisible(false);
    this.player.setVisible(false);
    this.hamsterIdleVisual
      .setVisible(true)
      .setPosition(this.player.x, this.player.y + HAMSTER_IDLE_FEET_DY)
      .setFlipX(this.player.flipX)
      .setAlpha(this.player.alpha);

    if (
      this.hamsterIdleVisual.anims.isPlaying &&
      this.hamsterIdleVisual.anims.currentAnim?.key === "hamster-idle"
    ) {
      return;
    }

    this.hamsterIdleVisual.anims.play("hamster-idle");
  }

  playHamsterJump(falling) {
    this.hideRoboVisual();
    this.hamsterIdleVisual.anims.stop();
    this.hamsterIdleVisual.setVisible(false);
    this.player.anims.stop();
    this.player.setVisible(false);

    const animation = falling ? "hamster-jump-fall" : "hamster-jump-rise";
    this.hamsterJumpVisual
      .setVisible(true)
      .setPosition(this.player.x, this.player.y)
      .setFlipX(this.player.flipX)
      .setAlpha(this.player.alpha);

    if (this.hamsterJumpVisual.anims.currentAnim?.key !== animation) {
      this.hamsterJumpVisual.anims.play(animation);
    }
  }

  // --- 🤖 Robo ---------------------------------------------------------------------------------------------
  // The player sprite stays invisible and keeps its one fixed hitbox; roboVisual does all the drawing.
  hideRoboVisual() {
    this.roboAnimKey = null;
    this.roboVisual.anims.stop();
    this.roboVisual.setVisible(false);
  }

  // Put roboVisual where the body is (called every frame after physics, and whenever the art changes)
  syncRoboVisual() {
    if (!this.roboVisual || !this.roboVisual.visible) return;
    const view = this.roboView;
    this.roboVisual
      .setPosition(this.player.x + view.dx, this.player.y + view.dy)
      .setAlpha(this.player.alpha);
  }

  showRobo(viewName, animation, restart = false) {
    this.hamsterIdleVisual.anims.stop();
    this.hamsterIdleVisual.setVisible(false);
    this.hamsterJumpVisual.anims.stop();
    this.hamsterJumpVisual.setVisible(false);
    this.player.anims.stop();
    this.player.setVisible(false);

    const view = ROBO_VIEW[viewName];
    const visual = this.roboVisual;
    if (visual.texture.key !== view.texture) visual.setTexture(view.texture, 0);
    visual
      .setOrigin(view.originX, view.originY)
      .setDisplaySize(view.width, view.height)
      .setFlipX(false)
      .setVisible(true);
    this.roboView = view;

    // Looping clips (idle / run) restart if they stopped; one-shot clips (rise / fall / land) play once and hold
    // their last frame, so they only start when the clip changes (or when asked to restart).
    const loops = animation === "robo-idle" || animation.startsWith("robo-run");
    if (
      restart ||
      this.roboAnimKey !== animation ||
      (loops && !visual.anims.isPlaying)
    ) {
      visual.anims.play(animation);
      this.roboAnimKey = animation;
    }
    this.syncRoboVisual();
  }

  playRoboIdle() {
    this.showRobo("idle", "robo-idle");
  }

  playRoboJump(falling) {
    this.roboLandingUntil = 0;
    this.showRobo("jump", falling ? "robo-jump-fall" : "robo-jump-rise");
  }

  playRoboLand() {
    this.roboLandingUntil = this.time.now + 140; // 2 frames at 14fps
    this.showRobo("jump", "robo-land", true);
  }

  playRoboRun(direction) {
    this.roboLandingUntil = 0;
    const isLeft = direction === "left";
    this.showRobo(
      isLeft ? "left" : "right",
      isLeft ? "robo-run-left" : "robo-run-right",
    );
  }

  onFireGirlAnimationComplete(animation) {
    if (animation.key === "firegirl-double-jump") {
      this.fireGirlDoubleJumpPlaying = false;
    }
  }

  syncFireGirlVisual() {
    if (!this.fireGirlVisual || !this.fireGirlVisual.visible) return;
    const running = this.fireGirlAnimKey?.startsWith("firegirl-run-");
    this.fireGirlVisual
      .setPosition(
        this.player.x,
        this.player.body.bottom - this.fireGirlVisual.displayHeight / 2,
      )
      .setFlipX(running ? false : this.player.flipX)
      .setAlpha(this.player.alpha);
  }

  hideFireGirlVisual() {
    this.fireGirlDoubleJumpPlaying = false;
    this.fireGirlAnimKey = null;
    this.fireGirlVisual.anims.stop();
    this.fireGirlVisual.setVisible(false);
  }

  showFireGirl(animation, restart = false) {
    const texture = FIREGIRL_ANIMATION_TEXTURES[animation];

    this.hideRoboVisual();
    this.hamsterIdleVisual.anims.stop();
    this.hamsterIdleVisual.setVisible(false);
    this.hamsterJumpVisual.anims.stop();
    this.hamsterJumpVisual.setVisible(false);
    this.player.anims.stop();
    this.player.setVisible(false);

    if (this.fireGirlVisual.texture.key !== texture) {
      this.fireGirlVisual.setTexture(texture, 0);
    }
    const [displayWidth, displayHeight] = FIREGIRL_TEXTURE_SIZE[texture];
    this.fireGirlVisual
      .setDisplaySize(displayWidth, displayHeight)
      .setVisible(true);

    const looping = animation.endsWith("-idle") || animation.includes("-run-");
    if (
      restart ||
      this.fireGirlAnimKey !== animation ||
      (looping && !this.fireGirlVisual.anims.isPlaying)
    ) {
      this.fireGirlVisual.anims.play(animation);
      this.fireGirlAnimKey = animation;
    }
    this.syncFireGirlVisual();
  }

  updateFireGirlAnimation(onGround, movingLeft, movingRight) {
    if (!this.fireGirlMode) return;

    const body = this.player.body;
    if (onGround) {
      this.fireGirlDoubleJumpPlaying = false;
      if (movingLeft) this.showFireGirl("firegirl-run-left");
      else if (movingRight) this.showFireGirl("firegirl-run-right");
      else this.showFireGirl("firegirl-idle");
      return;
    }

    if (this.fireGirlDoubleJumpPlaying) return;
    if (body.velocity.y > 0) {
      this.showFireGirl("firegirl-fall");
      return;
    }
    if (
      this.jumpCount === 1 &&
      this.fireGirlAnimKey === "firegirl-jump" &&
      this.fireGirlVisual.anims.isPlaying
    ) {
      return;
    }
    this.showFireGirl("firegirl-rise");
  }

  update() {
    if (this.gameOver) return;

    // 🚩 Past the flag: the player walks off by themselves while the world carries on
    if (this.gameWon) {
      this.walkOffScreen();
      this.moveWorld();
      return;
    }

    if (this.player.y > this.worldHeight + 50) {
      // below world bottom
      this.loseLife("fall");
      return;
    }

    // Press H to switch between the original hero and the hamster.
    if (Phaser.Input.Keyboard.JustDown(this.hamsterToggleKey)) {
      this.hamsterMode = !this.hamsterMode;
      this.fireGirlMode = false;
      this.hideFireGirlVisual();
      this.player.anims.stop();

      if (this.hamsterMode) {
        this.roboMode = false;
        this.setPlayerAppearance(
          "hamsterRun",
          0,
          HAMSTER_DISPLAY_SIZE,
          HAMSTER_DISPLAY_SIZE,
          HAMSTER_FOOT_OFFSET,
        );
        this.playHamsterIdle();
        localStorage.setItem("selectedCharacter", "hamster");
      } else {
        this.roboMode = false;
        this.hideRoboVisual();
        this.hamsterIdleVisual.anims.stop();
        this.hamsterIdleVisual.setVisible(false);
        this.hamsterJumpVisual.anims.stop();
        this.hamsterJumpVisual.setVisible(false);
        this.player.setVisible(true);
        this.setPlayerAppearance("player", undefined, 32, 48);
        this.player.anims.play("idle", true);
        localStorage.setItem("selectedCharacter", "oni");
      }
    }

    // Movement — keyboard OR mobile buttons
    const goLeft = this.cursors.left.isDown || this.mobileLeft;
    const goRight = this.cursors.right.isDown || this.mobileRight;

    // ⏳ Standing in quicksand (Lost Sands): you wade slowly and can only make small jumps
    const inQuicksand = this.time.now < (this.inQuicksandUntil || 0);
    const runSpeed = inQuicksand ? 90 : 220;
    const moveSpeed =
      this.hamsterMode &&
      !this.player.body.touching.down &&
      !inQuicksand
        ? runSpeed * HAMSTER_AIR_SPEED_MULTIPLIER
        : runSpeed;

    if (goLeft) {
      this.player.setVelocityX(-moveSpeed);

      if (!this.hamsterMode && !this.roboMode && !this.fireGirlMode) {
        this.player.anims.play("walk", true);
      }

      this.player.setFlipX(
        this.roboMode ? false : this.fireGirlMode ? true : this.hamsterMode,
      );
    } else if (goRight) {
      this.player.setVelocityX(moveSpeed);

      if (!this.hamsterMode && !this.roboMode && !this.fireGirlMode) {
        this.player.anims.play("walk", true);
      }

      this.player.setFlipX(
        this.roboMode ? false : this.fireGirlMode ? false : !this.hamsterMode,
      );
    } else {
      this.player.setVelocityX(0);

      if (!this.hamsterMode && !this.roboMode && !this.fireGirlMode) {
        this.player.anims.play("idle", true);
      }
    }

    // Jump: buffered/coyote input for every character, plus a second Fire Girl jump in mid-air.
    //   • jump buffer: a press just BEFORE landing still counts (130 ms)
    //   • coyote time: a press just AFTER running off a ledge still counts (100 ms)
    // Touch taps record _jumpPressedAt themselves in createMobileControls().
    const now = performance.now();
    if (this.jumpKeys.some((key) => Phaser.Input.Keyboard.JustDown(key)))
      this._jumpPressedAt = now;
    const body = this.player.body;
    const physicallyGrounded = body.touching.down && body.velocity.y >= 0;
    if (physicallyGrounded) {
      this.jumpCount = 0;
      this._lastGroundedAt = now;
    }

 if (
      this.fireGirlMode &&
      this.jumpCount === 0 &&
      !physicallyGrounded &&
      now - this._lastGroundedAt > 100
    ) {
      this.jumpCount = 1;
    }

    const jumpBuffered = now - this._jumpPressedAt <= 130;
    if (jumpBuffered) {
      const firstJumpAvailable =
        this.jumpCount === 0 && now - this._lastGroundedAt <= 100;
      const secondJumpAvailable =
        this.fireGirlMode && this.jumpCount === 1 && !physicallyGrounded;

      if (firstJumpAvailable || secondJumpAvailable) {
        this.jumpCount = Math.min(2, this.jumpCount + 1);
        body.setVelocityY(
          secondJumpAvailable ? -600 : inQuicksand ? -420 : -600,
        );
        SoundManager.play("jump");
        this._jumpPressedAt = -Infinity;
        this._lastGroundedAt = -Infinity;

        if (this.fireGirlMode) {
          if (secondJumpAvailable) {
            this.fireGirlDoubleJumpPlaying = true;
            this.showFireGirl("firegirl-double-jump", true);
          } else {
            this.showFireGirl("firegirl-jump", true);
          }
        }
      }
      // (A press with no jumps left is kept for its 130 ms, like for every other character, so a tap just before
      // landing still jumps on landing. It used to be thrown away for Fire Girl after her second jump.)
    }

    // Heavier gravity on the way DOWN (same jump height, quicker landing)
    const falling =
      this.player.body.velocity.y > 0 && !this.player.body.touching.down;
    this.player.body.setGravityY(falling ? FALL_GRAVITY : RISE_GRAVITY);

    const onGround = body.touching.down && body.velocity.y >= 0;
    if (this.hamsterMode) {
      if (!onGround || this.player.body.velocity.y < 0) {
        this.playHamsterJump(this.player.body.velocity.y > 0);
      } else if (goLeft || goRight) {
        this.playHamsterRun();
      } else {
        this.playHamsterIdle();
      }
    } else if (this.roboMode) {
      const vy = this.player.body.velocity.y;
      const landing = this.time.now < this.roboLandingUntil;
      if (!onGround || vy < 0) this.playRoboJump(vy > 0);
      else if (this.wasInAir && !goLeft && !goRight) this.playRoboLand();
      else if (goLeft) this.playRoboRun("left");
      else if (goRight) this.playRoboRun("right");
      else if (!landing) this.playRoboIdle(); // let the 2-frame landing clip finish first
    }
    this.updateFireGirlAnimation(onGround, goLeft, goRight);
    if (this.wasInAir && onGround) {
      Particles.landDust(this, this.player.x, this.player.y + 20);
    }
    this.wasInAir = !onGround;

    this.moveWorld();

    const hamsterVisual = this.hamsterJumpVisual.visible
      ? this.hamsterJumpVisual
      : this.hamsterIdleVisual;
    if (hamsterVisual.visible) {
      // the idle poses are pinned at the paws, the jump art at the middle of its frame
      const dy = hamsterVisual === this.hamsterIdleVisual ? HAMSTER_IDLE_FEET_DY : 0;
      hamsterVisual
        .setPosition(this.player.x, this.player.y + dy)
        .setFlipX(this.player.flipX)
        .setAlpha(this.player.alpha);
    }

    this.updateProgressBar();
  }

  // Everything that keeps moving whether or not the player is in control
  moveWorld() {
    // ⚡ Shapes are rebuilt every frame even when nobody can see them, which is what made the busy levels
    // lag. So anything outside the camera is hidden; hiding only skips the drawing, it still moves and collides.
    const cam = this.cameras.main;
    const viewLeft = cam.scrollX - 80,
      viewRight = cam.scrollX + cam.width + 80;
    const onScreen = (x, width = 0) => x + width > viewLeft && x < viewRight;

    this.plainPlatforms.forEach((p) => p.gfx.setVisible(onScreen(p.x, p.w)));

    // 👾 Move enemies
    this.enemies.forEach((enemy) => {
      if (!enemy.body.active) return;

      if (enemy.movingPlatform) {
        const platformLimit = Math.max(
          0,
          enemy.movingPlatform.w / 2 - enemy.body.body.width / 2 - 4,
        );
        enemy.platformOffsetX +=
          (enemy.speed * enemy.platformDirection * this.game.loop.delta) / 1000;
        if (enemy.platformOffsetX >= platformLimit) {
          enemy.platformOffsetX = platformLimit;
          enemy.platformDirection = -1;
        } else if (enemy.platformOffsetX <= -platformLimit) {
          enemy.platformOffsetX = -platformLimit;
          enemy.platformDirection = 1;
        }
        enemy.direction = enemy.platformDirection;
        enemy.body.setVelocity(0, 0);
        enemy.body.setPosition(
          enemy.movingPlatform.body.x + enemy.platformOffsetX,
          enemy.movingPlatform.body.y -
            enemy.movingPlatform.h / 2 -
            enemy.body.body.height / 2,
        );
      } else {
        enemy.body.setVelocityX(enemy.speed * enemy.direction);
        if (enemy.body.x >= enemy.right) {
          enemy.direction = -1;
        } else if (enemy.body.x <= enemy.left) {
          enemy.direction = 1;
        }
      }

      // Only the picture bobs or stretches, never the hitbox
      const wave = Math.sin(this.time.now / 300 + enemy.bobPhase);
      enemy.gfx.x = enemy.body.x;
      enemy.gfx.setVisible(onScreen(enemy.body.x));
      if (enemy.kind === "fish") {
        enemy.gfx.y = enemy.body.y + wave * 3;
        enemy.gfx.setScale(enemy.direction, 1);
      } else if (enemy.kind === "ghost") {
        // fades away (harmless) for a while, then comes back (dangerous); like the sand creatures burrowing
        if (this.time.now > enemy.nextSwitch) {
          const fading = !enemy.ghostHidden;
          enemy.ghostHidden = fading;
          enemy.nextSwitch =
            this.time.now + (fading ? 1600 : 2600) + Math.random() * 700;
          this.tweens.killTweensOf(enemy.gfx);
          if (fading) {
            enemy.burrowed = true;
            this.tweens.add({ targets: enemy.gfx, alpha: 0.1, duration: 350 });
          } else {
            // it only becomes dangerous once it has fully appeared again
            this.tweens.add({
              targets: enemy.gfx,
              alpha: 0.92,
              duration: 350,
              onComplete: () => {
                if (!enemy.ghostHidden) enemy.burrowed = false;
              },
            });
          }
        }
        enemy.gfx.y =
          enemy.body.y + Math.sin(this.time.now / 400 + enemy.bobPhase) * 6;
        enemy.gfx.setScale(enemy.direction, 1);
      } else if (enemy.kind === "skeleton") {
        // 🚶 walk cycle: count the distance it has really moved, and turn that into a pose (0-7)
        if (enemy.lastX === undefined) {
          enemy.lastX = enemy.body.x;
          enemy.walked = enemy.bobPhase * 10;
          enemy.pose = 0;
        }
        enemy.walked += Math.abs(enemy.body.x - enemy.lastX);
        enemy.lastX = enemy.body.x;
        const stride = (enemy.walked / SKELETON_STRIDE) % 1; // 0 -> 1 over one full stride
        const pose = Math.floor(stride * SKELETON_POSES);
        if (pose !== enemy.pose) {
          // only swap the picture when the pose changes
          enemy.pose = pose;
          enemy.gfx.setTexture(
            this.enemyTexture("skeleton", enemy.color, pose),
          );
        }
        // the body is lowest when the feet are apart and rises as the legs pass each other: twice per stride
        const legsApart = Math.abs(Math.cos(stride * Math.PI * 2));
        enemy.gfx.y = enemy.body.y - (1 - legsApart) * 2.5;
        enemy.gfx.setScale(enemy.direction, 1);
        enemy.gfx.angle =
          enemy.direction * (1.5 + Math.sin(stride * Math.PI * 4) * 1); // leans into the walk, rocking a little each step
      } else if (enemy.kind === "guard") {
        // a statue until you come close; then its eyes light up and it marches
        const awake = Math.abs(this.player.x - enemy.body.x) < 300;
        if (awake !== enemy.awake) {
          enemy.awake = awake;
          enemy.gfx.setTexture(this.enemyTexture("guard", enemy.color, !awake));
        }
        if (!awake) enemy.body.setVelocityX(0);
        enemy.gfx.y =
          enemy.body.y -
          (awake
            ? Math.abs(Math.sin(this.time.now / 150 + enemy.bobPhase)) * 2
            : 0); // stomps as it walks
        enemy.gfx.setScale(enemy.direction, 1);
      } else if (enemy.kind === "snake" || enemy.kind === "viper") {
        enemy.gfx.y = enemy.body.y;
        enemy.gfx.setScale(
          enemy.direction * (1 + wave * 0.07),
          1 - wave * 0.07,
        ); // stretches and squashes as it slithers
      } else if (enemy.kind === "demon") {
        const flicker = Math.sin(this.time.now / 70 + enemy.bobPhase) * 0.06; // the flames flicker
        enemy.gfx.y = enemy.body.y + wave * 4;
        enemy.gfx.setScale(enemy.direction * (1 - flicker * 0.5), 1 + flicker);
      } else if (enemy.kind === "frog") {
        // hops every second or two; squats on the ground, stretches in the air
        const grounded =
          enemy.body.body.blocked.down || enemy.body.body.touching.down;
        if (grounded && this.time.now > enemy.nextHop) {
          enemy.body.setVelocityY(-260);
          enemy.nextHop = this.time.now + 1300 + Math.random() * 1300;
        }
        enemy.gfx.y = enemy.body.y;
        enemy.gfx.setScale(
          enemy.direction * (grounded ? 1.06 : 0.92),
          grounded ? 0.92 : 1.12,
        );
      } else if (enemy.kind === "scorpion") {
        enemy.gfx.y = enemy.body.y;
        enemy.gfx.setScale(
          enemy.direction,
          1 + Math.sin(this.time.now / 120 + enemy.bobPhase) * 0.04,
        ); // tail twitches
      } else if (enemy.kind === "sand") {
        // burrows under the sand for a while (harmless, moves faster), then bursts out (dangerous)
        if (this.time.now > enemy.nextSwitch) {
          enemy.burrowed = !enemy.burrowed;
          enemy.nextSwitch =
            this.time.now +
            (enemy.burrowed ? 1500 : 2200) +
            Math.random() * 600;
          enemy.gfx.setTexture(
            this.enemyTexture("sand", enemy.color, enemy.burrowed),
          );
          this.sandBurst(enemy.body.x, enemy.body.y + 12);
        }
        enemy.body.setVelocityX(
          enemy.speed * enemy.direction * (enemy.burrowed ? 1.4 : 1),
        );
        enemy.gfx.y = enemy.body.y;
        enemy.gfx.setScale(
          enemy.direction,
          enemy.burrowed ? 1 : 1 + wave * 0.05,
        );
      } else if (enemy.kind === "bug") {
        const buzz = Math.sin(this.time.now / 40 + enemy.bobPhase) * 0.12; // wings beating fast
        enemy.gfx.y =
          enemy.body.y + Math.sin(this.time.now / 180 + enemy.bobPhase) * 5;
        enemy.gfx.setScale(enemy.direction, 1 + buzz * 0.4);
      } else if (enemy.kind === "lava") {
        enemy.gfx.y = enemy.body.y;
        enemy.gfx.setScale(
          enemy.direction * (1 + wave * 0.05),
          1 - wave * 0.05,
        ); // oozes as it crawls
      } else if (enemy.kind === "mutant") {
        enemy.gfx.y = enemy.body.y + wave * 2;
        enemy.gfx.setScale(
          enemy.direction * (1 + wave * 0.03),
          1 - wave * 0.03,
        );
      } else if (enemy.kind === "robot") {
        enemy.gfx.y = enemy.body.y;
        enemy.gfx.setScale(enemy.direction, 1);
      } else {
        enemy.gfx.y = enemy.body.y - 16;
        enemy.gfx.setScale(enemy.direction, 1);
      }
    });

    // 🛗 Move platforms back and forth
    this.movingPlatforms.forEach((mp) => {
      if (mp.body.x >= mp.right) mp.direction = -1;
      else if (mp.body.x <= mp.left) mp.direction = 1;
      mp.body.setVelocityX(mp.speed * mp.direction);
      mp.gfx.x = mp.body.x - mp.w / 2;
      mp.gfx.y = mp.body.y - mp.h / 2 - mp.overY;
      mp.gfx.setVisible(onScreen(mp.gfx.x, mp.w));
    });

    // 🔄 Sync coins
    this.coinGraphics.forEach(({ coin, gfx }) => {
      if (coin.active) {
        gfx.x = coin.x;
        gfx.y = coin.y;
        gfx.setVisible(onScreen(coin.x));
      }
    });
  }

  // 🚩 After touching the flag: keep walking right until fully off the screen, then finish the level
  walkOffScreen() {
    const body = this.player.body;
    this.player.setVelocityX(220);
    if (this.hamsterMode) this.playHamsterRun();
    else if (this.roboMode) this.playRoboRun("right");
    else if (this.fireGirlMode) {
      this.player.setFlipX(false);
      this.showFireGirl("firegirl-run-right");
    } else this.player.anims.play("walk", true);
    if (!this.fireGirlMode) {
      this.player.setFlipX(this.roboMode ? false : !this.hamsterMode);
    }
    body.setGravityY(
      body.velocity.y > 0 && !body.touching.down ? FALL_GRAVITY : RISE_GRAVITY,
    );

    const cam = this.cameras.main;
    if (this.player.x - this.player.displayWidth / 2 > cam.scrollX + cam.width)
      this.finishLevel();
  }

  finishLevel() {
    if (!this.finishData) return;
    const data = this.finishData;
    this.finishData = null; // only ever finish once
    fadeToScene(this, "GameOverScene", data, { duration: FADE.levelWon });
  }

  hitEnemy(player, enemyBody) {
    if (this.invincible) return;
    if (enemyBody.enemyRef && enemyBody.enemyRef.burrowed) return; // a sand creature under the sand (or a faded ghost) can't hurt you
    this.loseLife("enemy");
  }

  loseLife(cause = "enemy") {
    if (this.gameWon) return; // the level is already won
    // Falls and pools/quicksand always cost a life; enemies and electrical hazards respect invincibility.
    if (
      this.invincible &&
      !["fall", "lava", "toxic", "quicksand"].includes(cause)
    )
      return;
    this.jumpCount = 0;
    this._jumpPressedAt = -Infinity;
    this._lastGroundedAt = -Infinity;
    this.fireGirlDoubleJumpPlaying = false;
    this.fireGirlAnimKey = null;
    this.fireGirlVisual.anims.stop();
    this.tweens.killTweensOf(this.player); // stop the old blink, so it can't end the new one early
    SoundManager.play("hit");
    Particles.deathBurst(this, this.player.x, this.player.y);
    this.lives--;

    const hearts = "❤️".repeat(Math.max(0, this.lives));
    this.livesText.setText("Lives: " + hearts);

    if (this.lives <= 0) {
      this.triggerGameOver(cause);
      return;
    }

    this.player.setPosition(this.respawnPoint[0], this.respawnPoint[1]);
    this.player.setVelocity(0, 0);

    this.invincible = true;

    this.tweens.add({
      targets: this.player,
      alpha: 0,
      duration: 150,
      yoyo: true,
      repeat: 5,
      onComplete: () => {
        this.player.setAlpha(1);
        this.invincible = false;
      },
    });
  }

  collectCoin(player, coin) {
    if (coin.gfx) coin.gfx.setVisible(false);
    coin.disableBody(true, true);
    SoundManager.play("coin");
    Particles.coinBurst(this, coin.x, coin.y);

    this.score += 10;
    this.scoreText.setText("Score: " + this.score);

    const collected = this.totalCoins - this.coins.countActive();
    this.coinCountText.setText(`Coins: ${collected} / ${this.totalCoins}`);
  }

  reachFlag() {
    if (this.gameWon) return;
    Particles.flagBurst(this, this.flag.x, this.flag.y);
    this.triggerWin();
  }

  pauseGame() {
    if (this.gameOver || this.gameWon) return;
    SoundManager.pauseBackground();
    this.scene.pause("GameScene");
    this.scene.launch("PauseScene");
  }

  triggerGameOver(cause) {
    this.gameOver = true;
    this.jumpCount = 0;
    this.fireGirlDoubleJumpPlaying = false;
    SoundManager.play("gameover");
    SoundManager.stopBackground();
    this.hamsterIdleVisual.anims.stop();
    this.hamsterIdleVisual.setVisible(false);
    this.hamsterJumpVisual.anims.stop();
    this.hamsterJumpVisual.setVisible(false);
    this.hideRoboVisual();
    this.hideFireGirlVisual();
    this.player.setVisible(false);
    this.player.setVelocityX(0);
    this.player.setVelocityY(0);
    fadeToScene(
      this,
      "GameOverScene",
      {
        won: false,
        score: this.score,
        currentLevel: this.currentLevel,
        timeLeft: this.timeLeft,
        cause,
        difficulty: this.difficultyKey,
        progress: this.player.x / this.worldWidth, // how far along the level you got
      },
      { duration: FADE.gameOver }, // the slowest fade in the game: losing deserves a moment
    );
  }

  triggerWin() {
    this.gameWon = true;
    SoundManager.play("win");
    SoundManager.stopBackground();
    Particles.winCelebration(this);

    // Bonus score for remaining time
    const timeBonus = this.timeLeft * 2;
    this.score += timeBonus;

    // ⭐ Numbers for the star rating, taken at the moment the flag is reached
    const finishStats = {
      timeLeft: this.timeLeft,
      timeLimit: levels[this.currentLevel].timeLimit,
      coins: this.totalCoins - this.coins.countActive(),
      totalCoins: this.totalCoins,
      lives: this.lives,
      difficulty: this.difficultyKey,
    };

    // The camera stays where it is, and walkOffScreen() (from update) takes the player out of the picture
    this.cameras.main.stopFollow();
    this.finishData = {
      won: true,
      score: this.score,
      currentLevel: this.currentLevel,
      timeBonus,
      ...finishStats,
    };
    this.time.delayedCall(8000, () => this.finishLevel()); // just in case something ever blocks the way
  }
}
