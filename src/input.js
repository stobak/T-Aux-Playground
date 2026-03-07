const TRACKED_KEYS = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  " ": "shoot",
  Space: "shoot",
};

export class InputHandler {
  constructor(target = globalThis?.window ?? null) {
    this.target = target;
    this.state = {
      up: false,
      down: false,
      left: false,
      right: false,
      shoot: false,
    };

    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);

    this.attach();
  }

  attach() {
    if (!this.target?.addEventListener) {
      return;
    }

    this.target.addEventListener("keydown", this.handleKeyDown);
    this.target.addEventListener("keyup", this.handleKeyUp);
  }

  detach() {
    if (!this.target?.removeEventListener) {
      return;
    }

    this.target.removeEventListener("keydown", this.handleKeyDown);
    this.target.removeEventListener("keyup", this.handleKeyUp);
  }

  destroy() {
    this.detach();
    this.reset();
  }

  reset() {
    for (const key of Object.keys(this.state)) {
      this.state[key] = false;
    }
  }

  isPressed(action) {
    return Boolean(this.state[action]);
  }

  getMovementState() {
    return { ...this.state };
  }

  handleKeyDown(event) {
    this.setKeyState(event, true);
  }

  handleKeyUp(event) {
    this.setKeyState(event, false);
  }

  setKeyState(event, isPressed) {
    const action = TRACKED_KEYS[event.key] ?? TRACKED_KEYS[event.code];

    if (!action) {
      return;
    }

    this.state[action] = isPressed;

    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
  }
}
