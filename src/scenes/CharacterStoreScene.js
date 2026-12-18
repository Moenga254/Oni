import { makeButton } from "../utils/Button.js";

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
  }

  create() {
    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    const centerX = width / 2;
    const centerY = height / 2;

    // Background
    this.cameras.main.setBackgroundColor("#10091f");

    // Store title
    this.add
      .text(centerX, 45, "CHARACTER STORE", {
        fontSize: "30px",
        fontStyle: "bold",
        color: "#ffd23f",
      })
      .setOrigin(0.5);

    this.characters = [
      {
        id: "oni",
        name: "Oni",
        texture: "storeOni",
        frame: 0,
        description:
          "The original hero. Balanced movement and reliable abilities.",
      },
      {
        id: "hamster",
        name: "Cloud Hamster",
        texture: "storeHamster",
        frame: 0,
        description:
          "A fluffy little adventurer with a special jumping and movement style.",
      },
    ];

    const savedCharacter = localStorage.getItem("selectedCharacter");
    this.currentIndex = Math.max(
      0,
      this.characters.findIndex((character) => character.id === savedCharacter),
    );

    // Character display
    this.characterImage = this.add.image(
      centerX,
      centerY - 35,
      "storeOni",
      0,
    );

    this.characterImage.setScale(2.5);
    this.characterImage.setScale(
      this.characters[this.currentIndex].id === "hamster" ? 0.17 : 2.5,
    );

    // Character name
    this.characterName = this.add
      .text(centerX, centerY + 65, "Oni", {
        fontSize: "26px",
        fontStyle: "bold",
        color: "#ffffff",
      })
      .setOrigin(0.5);

    makeButton(
      this,
      centerX - 150,
      centerY - 35,
      50,
      50,
      "◀",
      () => this.changeCharacter(-1),
      0x3a2e60,
      24,
    );

    makeButton(
      this,
      centerX + 150,
      centerY - 35,
      50,
      50,
      "▶",
      () => this.changeCharacter(1),
      0x3a2e60,
      24,
    );

    // Select button
    makeButton(
      this,
      centerX,
      centerY + 125,
      150,
      48,
      "SELECT",
      () => this.selectCharacter(),
      0x287a78,
      18,
    );

    // About button
    makeButton(
      this,
      centerX,
      centerY + 180,
      150,
      48,
      "ABOUT",
      () => this.showAbout(),
      0x4a3485,
      18,
    );

    // Exit button
    makeButton(
      this,
      width - 70,
      32,
      110,
      42,
      "EXIT",
      () => this.scene.start("MenuScene"),
      0xc23a2b,
      16,
    );

    this.selectionStatus = this.add
      .text(width / 2, height - 35, "", {
        fontSize: "18px",
        color: "#00ff88",
      })
      .setOrigin(0.5);

    if (savedCharacter) {
      const saved = this.characters[this.currentIndex];
      this.selectionStatus.setText(`${saved.name} selected`);
    }

    this.updateCharacter();
  }

  changeCharacter(direction) {
    this.currentIndex += direction;

    if (this.currentIndex < 0) {
      this.currentIndex = this.characters.length - 1;
    }

    if (this.currentIndex >= this.characters.length) {
      this.currentIndex = 0;
    }

    this.updateCharacter();
  }

  updateCharacter() {
    const character = this.characters[this.currentIndex];

    this.characterImage.setTexture(character.texture, character.frame);
    this.characterImage.setScale(character.id === "hamster" ? 0.17 : 2.5);
    this.characterImage.setOrigin(0.5);

    this.characterName.setText(character.name);
  }

  selectCharacter() {
    const character = this.characters[this.currentIndex];

    localStorage.setItem("selectedCharacter", character.id);
    this.selectionStatus.setText(`${character.name} selected!`);
  }

  showAbout() {
    if (this.aboutPanel) {
      this.aboutPanel.destroy();
      this.aboutPanel = null;
      return;
    }

    const width = this.cameras.main.width;
    const height = this.cameras.main.height;

    const character = this.characters[this.currentIndex];

    this.aboutPanel = this.add.container(width / 2, height / 2);

    const background = this.add.graphics();

    background.fillStyle(0x170e2d, 0.98);
    background.fillRoundedRect(-210, -95, 420, 190, 18);

    background.lineStyle(2, 0xffd23f, 0.8);
    background.strokeRoundedRect(-210, -95, 420, 190, 18);

    const title = this.add
      .text(0, -55, character.name, {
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
        wordWrap: {
          width: 340,
        },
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

    close.on("pointerdown", () => {
      this.aboutPanel.destroy();
      this.aboutPanel = null;
    });

    this.aboutPanel.add([
      background,
      title,
      description,
      close,
    ]);
  }
}