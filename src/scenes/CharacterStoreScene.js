import SoundManager from "../utils/SoundManager.js";
import { makeButton } from "../utils/Button.js";
import { fadeToScene, FADE } from "../utils/Transitions.js";

// 🛍️ Character store. Laid out for an 800x450 screen and centred on wider or taller ones;
// the background always fills the whole screen (same approach as MenuScene).
//
// makeButton signature: makeButton(scene, x, y, w, h, label, COLOR, ONCLICK, fontSize)
// (colour comes BEFORE the click handler.)
const TITLE_FONT = "Georgia, 'Times New Roman', serif";

export default class CharacterStoreScene extends Phaser.Scene {
  constructor() {
    super("CharacterStoreScene");
  }

  preload() {
    this.load.spritesheet("storeOni", "/assets/dude.png", {
      frameWidth: 32,
      frameHeight: 48,
    });
    this.load.spritesheet("storeHamster", "/assets/hamster-idle.png", {
      frameWidth: 384,
      frameHeight: 252,
    });
    this.load.image("storeRobo", "/assets/Robo.png");
    this.load.image("storeChibiFireGirl", "/assets/Chibi Fire Girl.png");
    this.load.audio("storeMusic", "/assets/audio/Store.mp3");
  }

  create(data = {}) {
    SoundManager.startBackground(this, "storeMusic");

    const camW = this.cameras.main.width;
    const camH = this.cameras.main.height;
    const cx = camW / 2;
    const top = Math.max(0, (camH - 450) / 2);

    this.cx = cx;
    this.feetY = top + 250; // where the character's feet rest on the pedestal
    this.isAnimating = false;
    this.aboutPanel = null;

    if (!data.resized) this.cameras.main.fadeIn(300, 0, 0, 0);

    // Redraw to fit when the window is resized or the phone is rotated
    let redrawing = false;
    const onResize = () => {
      if (redrawing) return;
      redrawing = true;
      this.time.delayedCall(120, () => this.scene.restart({ resized: true }));
    };
    this.scale.on("resize", onResize);
    this.events.once("shutdown", () => this.scale.off("resize", onResize));

    this.drawBackground(camW, camH);

    // ---------------------------------------------------------------
    // Data
    // ---------------------------------------------------------------
    this.characters = [
      {
        id: "oni",
        name: "Oni",
        texture: "storeOni",
        frame: 0,
        scale: 2.5,
        description:
          "The original hero. Balanced movement and reliable abilities.",
      },
      {
        id: "hamster",
        name: "Cloud Hamster",
        texture: "storeHamster",
        frame: 0,
        scale: 0.3, // frame is 384x252, so this is about 115px wide
        description:
          "A fluffy little adventurer with a special jumping and movement style.",
      },
      {
        id: "robo",
        name: "Robo",
        texture: "storeRobo",
        frame: 0,
        scale: 0.12,
        description:
          "A cheerful robot with dedicated left- and right-facing run animations.",
      },
      {
        id: "chibi-fire-girl",
        name: "Chibi Fire Girl",
        texture: "storeChibiFireGirl",
        frame: 0,
        scale: 0.1,
        description: "A fiery hero with a two-stage, fire-powered jump.",
      },
    ];

    this.savedId = localStorage.getItem("selectedCharacter");
    this.currentIndex = Math.max(
      0,
      this.characters.findIndex((c) => c.id === this.savedId),
    );

    // ---------------------------------------------------------------
    // Title
    // ---------------------------------------------------------------
    this.add
      .text(cx, top + 42, "Character Store", {
        fontFamily: TITLE_FONT,
        fontSize: "38px",
        fontStyle: "bold",
        color: "#ffd23f",
        stroke: "#3a0d12",
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    // ---------------------------------------------------------------
    // Stage: framed panel + pedestal + character
    // ---------------------------------------------------------------
    const stage = this.add.graphics();
    stage.fillStyle(0x170e2d, 0.9);
    stage.fillRoundedRect(cx - 125, top + 85, 250, 205, 20);
    stage.lineStyle(2, 0xffd23f, 0.5);
    stage.strokeRoundedRect(cx - 125, top + 85, 250, 205, 20);

    this.add.ellipse(cx, this.feetY + 8, 140, 22, 0x000000, 0.45);
    this.add.ellipse(cx, this.feetY + 4, 126, 18, 0x4a3485, 1);

    this.characterImage = this.add
      .image(cx, this.feetY, "storeOni", 0)
      .setOrigin(0.5, 1);

    // Gentle idle bob
    this.tweens.add({
      targets: this.characterImage,
      y: this.feetY - 5,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });

    this.selectedBadge = this.add
      .text(cx, top + 108, "✓ Selected", {
        fontSize: "15px",
        fontStyle: "bold",
        color: "#00ff88",
        backgroundColor: "#0d3b2a",
        padding: { x: 10, y: 4 },
      })
      .setOrigin(0.5)
      .setVisible(false);

    // Name + page dots
    this.characterName = this.add
      .text(cx, top + 318, "", {
        fontFamily: TITLE_FONT,
        fontSize: "26px",
        fontStyle: "bold",
        color: "#ffffff",
        stroke: "#000000",
        strokeThickness: 4,
      })
      .setOrigin(0.5);

    this.dotsY = top + 345;
    this.dots = this.add.graphics();

    // ---------------------------------------------------------------
    // Left / right navigation (colour first, THEN click handler)
    // ---------------------------------------------------------------
    makeButton(this, cx - 185, top + 188, 54, 54, "◀", 0x3a2e60, () =>
      this.changeCharacter(-1), 24);
    makeButton(this, cx + 185, top + 188, 54, 54, "▶", 0x3a2e60, () =>
      this.changeCharacter(1), 24);

    // ---------------------------------------------------------------
    // Select + About
    // ---------------------------------------------------------------
    this.selectButton = makeButton(
      this,
      cx - 90,
      top + 388,
      150,
      48,
      "SELECT",
      0x287a78,
      () => this.selectCharacter(),
      18,
    );
    this.selectButtonText = this.selectButton.getAt(1);
    makeButton(this, cx + 90, top + 388, 150, 48, "ABOUT", 0x4a3485, () =>
      this.showAbout(), 18);

    // ---------------------------------------------------------------
    // Exit (back to the menu)
    // ---------------------------------------------------------------
    makeButton(this, camW - 70, top + 32, 110, 42, "EXIT", 0xc23a2b, () =>
      this.exitToMenu(), 16);

    // Status line
    this.selectionStatus = this.add
      .text(cx, top + 432, "", { fontSize: "16px", color: "#00ff88" })
      .setOrigin(0.5);

    // ---------------------------------------------------------------
    // Keyboard: ← → browse, Enter/Space select, Esc exit
    // ---------------------------------------------------------------
    this.input.keyboard.on("keydown-LEFT", () => this.changeCharacter(-1));
    this.input.keyboard.on("keydown-RIGHT", () => this.changeCharacter(1));
    this.input.keyboard.on("keydown-ENTER", () => this.selectCharacter());
    this.input.keyboard.on("keydown-SPACE", () => this.selectCharacter());
    this.input.keyboard.on("keydown-ESC", () => this.exitToMenu());

    this.updateCharacter();
  }

  // Dusk gradient + a few stars, matching the title screen's colours
  drawBackground(camW, camH) {
    const sky = this.add.graphics();
    sky.fillGradientStyle(0x150a2e, 0x150a2e, 0x4a1d4f, 0x4a1d4f, 1);
    sky.fillRect(0, 0, camW, camH);

    const stars = this.add.graphics();
    stars.fillStyle(0xffffff, 0.7);
    for (let i = 0; i < 40; i++) {
      // Fixed positions so the sky looks the same every visit
      const x = (i * 97) % camW;
      const y = (i * 53) % (camH * 0.7);
      stars.fillCircle(x, y, i % 5 === 0 ? 1.6 : 1);
    }
  }

  exitToMenu() {
    fadeToScene(this, "MenuScene", undefined, { duration: FADE.menu });
  }

  // -----------------------------------------------------------------
  // Navigation: wraps around and slides the character in/out
  // -----------------------------------------------------------------
  changeCharacter(direction) {
    if (this.isAnimating) return;
    this.isAnimating = true;
    this.closeAbout();

    this.tweens.add({
      targets: this.characterImage,
      x: this.cx - direction * 70,
      alpha: 0,
      duration: 110,
      ease: "Quad.easeIn",
      onComplete: () => {
        this.currentIndex =
          (this.currentIndex + direction + this.characters.length) %
          this.characters.length;
        this.updateCharacter();
        this.characterImage.x = this.cx + direction * 70;

        this.tweens.add({
          targets: this.characterImage,
          x: this.cx,
          alpha: 1,
          duration: 150,
          ease: "Quad.easeOut",
          onComplete: () => {
            this.isAnimating = false;
          },
        });
      },
    });
  }

  updateCharacter() {
    const character = this.characters[this.currentIndex];

    this.characterImage.setTexture(character.texture, character.frame);
    this.characterImage.setScale(character.scale);
    this.characterName.setText(character.name);
    this.selectedBadge.setVisible(
      !character.comingSoon && character.id === this.savedId,
    );
    this.selectButtonText.setText(character.comingSoon ? "COMING SOON!" : "SELECT");
    this.selectButtonText.setFontSize(character.comingSoon ? "13px" : "18px");
    if (character.comingSoon) {
      this.selectionStatus.setText("Coming soon!");
    } else {
      const saved = this.characters.find((c) => c.id === this.savedId);
      this.selectionStatus.setText(saved ? `${saved.name} selected` : "");
    }
    this.drawDots();
  }

  drawDots() {
    const spacing = 18;
    const startX = this.cx - ((this.characters.length - 1) * spacing) / 2;

    this.dots.clear();
    this.characters.forEach((_, i) => {
      const active = i === this.currentIndex;
      this.dots.fillStyle(active ? 0xffd23f : 0x6a55a8, 1);
      this.dots.fillCircle(startX + i * spacing, this.dotsY, active ? 5 : 4);
    });
  }

  // -----------------------------------------------------------------
  // Select (saves the same "selectedCharacter" key GameScene reads)
  // -----------------------------------------------------------------
  selectCharacter() {
    const character = this.characters[this.currentIndex];
    if (character.comingSoon) {
      this.selectionStatus.setText("Coming soon!");
      return;
    }

    localStorage.setItem("selectedCharacter", character.id);
    this.savedId = character.id;

    this.selectionStatus.setText(`${character.name} selected!`);
    this.selectedBadge.setVisible(true);

    this.tweens.add({
      targets: this.characterImage,
      scale: character.scale * 1.12,
      duration: 90,
      yoyo: true,
      ease: "Quad.easeOut",
    });
  }

  // -----------------------------------------------------------------
  // About panel
  // -----------------------------------------------------------------
  closeAbout() {
    if (this.aboutPanel) {
      this.aboutPanel.destroy();
      this.aboutPanel = null;
    }
  }

  showAbout() {
    if (this.aboutPanel) {
      this.closeAbout();
      return;
    }

    const camW = this.cameras.main.width;
    const camH = this.cameras.main.height;
    const character = this.characters[this.currentIndex];

    this.aboutPanel = this.add.container(camW / 2, camH / 2).setDepth(10);

    const background = this.add.graphics();
    background.fillStyle(0x170e2d, 0.98);
    background.fillRoundedRect(-210, -95, 420, 190, 18);
    background.lineStyle(2, 0xffd23f, 0.8);
    background.strokeRoundedRect(-210, -95, 420, 190, 18);

    const title = this.add
      .text(0, -55, character.name, {
        fontFamily: TITLE_FONT,
        fontSize: "25px",
        fontStyle: "bold",
        color: "#ffd23f",
      })
      .setOrigin(0.5);

    const description = this.add
      .text(0, 5, character.description, {
        fontSize: "17px",
        color: "#ffffff",
        align: "center",
        wordWrap: { width: 340 },
      })
      .setOrigin(0.5);

    const close = this.add
      .text(0, 65, "CLOSE", {
        fontSize: "18px",
        color: "#ff7777",
        fontStyle: "bold",
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    close.on("pointerdown", () => this.closeAbout());

    this.aboutPanel.add([background, title, description, close]);
  }
}