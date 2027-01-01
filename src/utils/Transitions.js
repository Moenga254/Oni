// 🎬 One place for the fade that plays when the game moves from one scene to another.
//
// Rules the whole game follows, so every hop feels like part of the same game:
//   • Every scene fades IN from black when it opens (fadeInScene).
//   • Every scene fades OUT to black before the next one starts (fadeToScene).
//   • Quick for menus (250 ms), a little slower for the big moments:
//       entering a level 300 ms, finishing a level 350 ms, losing the last life 500 ms.
//   • A second tap during a fade is ignored, so a double-tap can never start a scene twice.
export const FADE = {
  menu: 250,
  intoLevel: 300,
  levelWon: 350,
  gameOver: 500,
  fadeIn: 400,
};

export function fadeInScene(scene, duration = FADE.fadeIn) {
  scene.cameras.main.fadeIn(duration, 0, 0, 0);
}

// Fade the screen to black, then start `key`. `afterFade` (optional) runs just before the switch,
// e.g. to stop scenes that were running underneath.
export function fadeToScene(
  scene,
  key,
  data,
  { duration = FADE.menu, afterFade } = {},
) {
  if (scene._fadingOut) return;
  scene._fadingOut = true;
  // The scene object is reused next time it starts, so the guard must be cleared when it shuts down
  scene.events.once("shutdown", () => {
    scene._fadingOut = false;
  });

  const cam = scene.cameras.main;
  cam.once("camerafadeoutcomplete", () => {
    if (afterFade) afterFade();
    scene.scene.start(key, data);
  });
  cam.fadeOut(duration, 0, 0, 0);
}