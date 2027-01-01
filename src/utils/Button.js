// A rounded, shiny button that grows a little when you point at it.
// Used by the start screen, the pause screen and the end-of-level screens, so they all match.
// (x, y) is the button's centre. Returns the container holding the picture and the label.
export function makeButton(
  scene,
  x,
  y,
  w,
  h,
  label,
  color,
  onClick,
  fontSize = 22,
) {
  const hoverColor =
    Phaser.Display.Color.IntegerToColor(color).brighten(12).color;
  const g = scene.add.graphics();
  const draw = (hover) => {
    g.clear();
    g.fillStyle(0x000000, 0.35);
    g.fillRoundedRect(-w / 2 + 3, -h / 2 + 5, w, h, 14);
    g.fillStyle(hover ? hoverColor : color, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 14);
    g.fillStyle(0xffffff, 0.16);
    g.fillRoundedRect(-w / 2 + 4, -h / 2 + 4, w - 8, h / 2 - 4, {
      tl: 10,
      tr: 10,
      bl: 4,
      br: 4,
    });
    g.lineStyle(2, 0xffffff, hover ? 0.6 : 0.3);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 14);
  };
  draw(false);
  const text = scene.add
    .text(0, 0, label, {
      fontSize: `${fontSize}px`,
      fontStyle: "bold",
      color: "#ffffff",
      stroke: "#000000",
      strokeThickness: 3,
    })
    .setOrigin(0.5);
  const button = scene.add.container(x, y, [g, text]);

  const zone = scene.add
    .zone(x, y, w, h)
    .setInteractive({ useHandCursor: true });
  zone.on("pointerover", () => {
    draw(true);
    scene.tweens.add({ targets: button, scale: 1.05, duration: 120 });
  });
  zone.on("pointerout", () => {
    draw(false);
    scene.tweens.add({ targets: button, scale: 1, duration: 120 });
  });
  zone.on("pointerdown", onClick);
  return button;
}

export function makeMuteButton(scene, x, y, muted, onToggle) {
  const width = 48;
  const height = 42;
  const background = scene.add.graphics();
  const icon = scene.add.graphics();
  const button = scene.add.container(x, y, [background, icon]);
  const zone = scene.add
    .zone(x, y, width, height)
    .setInteractive({ useHandCursor: true });

  const drawBackground = (hover) => {
    background.clear();
    background.fillStyle(0x000000, 0.35);
    background.fillRoundedRect(-width / 2 + 2, -height / 2 + 4, width, height, 10);
    background.fillStyle(hover ? 0x514477 : 0x3a2e60, 1);
    background.fillRoundedRect(-width / 2, -height / 2, width, height, 10);
    background.lineStyle(2, 0xffffff, hover ? 0.6 : 0.3);
    background.strokeRoundedRect(-width / 2, -height / 2, width, height, 10);
  };

  const drawIcon = () => {
    icon.clear();
    icon.fillStyle(0xfff3b0, 1);
    icon.fillRect(-12, -5, 5, 10);
    icon.fillTriangle(-8, -5, 2, -11, 2, 0);
    icon.fillTriangle(-8, 5, 2, 0, 2, 11);
    icon.lineStyle(2.5, muted ? 0xff7777 : 0xffd23f, 1);

    if (muted) {
      icon.lineBetween(6, -5, 14, 5);
      icon.lineBetween(14, -5, 6, 5);
    } else {
      icon.lineBetween(5, -5, 8, -3);
      icon.lineBetween(8, -3, 9, 0);
      icon.lineBetween(9, 0, 8, 3);
      icon.lineBetween(8, 3, 5, 5);
      icon.lineBetween(10, -8, 14, -5);
      icon.lineBetween(14, -5, 16, 0);
      icon.lineBetween(16, 0, 14, 5);
      icon.lineBetween(14, 5, 10, 8);
    }
  };

  drawBackground(false);
  drawIcon();
  zone.on("pointerover", () => {
    drawBackground(true);
    scene.tweens.add({ targets: button, scale: 1.05, duration: 120 });
  });
  zone.on("pointerout", () => {
    drawBackground(false);
    scene.tweens.add({ targets: button, scale: 1, duration: 120 });
  });
  zone.on("pointerdown", () => {
    muted = onToggle();
    drawIcon();
  });

  return button;
}
