/** Keyboard / mouse / pointer-lock / gamepad state. Read `keys[code]`, `mouse.dx/dy` (per frame). */
export class Input {
  #textOwner=null;#textPanel=null;#textEscape=null;#textKey=null;#textPreviousPanel=null;#textUnlockPending=false;#blockedTextKeys=new Set();
  constructor(domElement, { pointerLock = true } = {}) {
    this.dom = domElement;
    this.keys = Object.create(null);     // KeyboardEvent.code -> true
    this.pressed = Object.create(null);  // codes pressed this frame (cleared on endFrame)
    this.pressedShift = Object.create(null); // modifier at key-down, even if key-up precedes the next frame
    this.released = Object.create(null);
    this.mouse = { dx: 0, dy: 0, dragDx: 0, dragDy: 0, wheel: 0, buttons: 0, x: 0, y: 0, clicked: 0 };
    this.pointerLocked = false;
    this.wantPointerLock = pointerLock;
    this.gamepad = null;
    this.enabled = true;
    // An active HUD may own Tab focus while the pointer is unlocked. Physics
    // keys stay on this same input owner; native widgets consume their own keys.
    this.keyboardFocusPanel = null;
    this.keyboardFocusActive = false;
    this._listeners = [];
    this._bind();
  }

  _on(target, type, fn, opts) { target.addEventListener(type, fn, opts); this._listeners.push([target, type, fn, opts]); }

  _bind() {
    const dom = this.dom;
    // Registered before instrument/HUD capture listeners: native editing stays
    // native, but no dialogue key can become a game/time/instrument command.
    this._on(window,'keydown',e=>{
      if(!this.#textOwner){if(this.#blockedTextKeys.has(e.code)){if(e.repeat){e.preventDefault();e.stopImmediatePropagation();return;}this.#blockedTextKeys.delete(e.code);}return;}
      this.#blockedTextKeys.add(e.code);e.stopImmediatePropagation();
      if(['F6','F7','F8','F9'].includes(e.code))e.preventDefault();
      if(e.code==='Escape'){e.preventDefault();this.#textEscape?.();return;}
      if(e.code==='Tab'){
        e.preventDefault();const nodes=[...this.#textPanel.querySelectorAll('button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),summary,a[href]')].filter(n=>n.getClientRects().length&&!n.closest('[hidden],[inert]'));
        if(nodes.length){const i=nodes.indexOf(document.activeElement),n=i<0?(e.shiftKey?nodes.length-1:0):(i+(e.shiftKey?-1:1)+nodes.length)%nodes.length;nodes[n].focus();}return;
      }
      if(this.#textKey?.(e)===true)e.preventDefault();
    },true);
    this._on(window,'keyup',e=>{this.#blockedTextKeys.delete(e.code);if(this.#textOwner)e.stopImmediatePropagation();},true);
    this._on(window, 'keydown', (e) => {
      if (!this.enabled) return;
      if (e.defaultPrevented) return;
      const panel=this.keyboardFocusPanel;
      if(e.code==='Escape'&&this.keyboardFocusActive){e.preventDefault();e.stopImmediatePropagation();this.leaveKeyboardFocus();return;}
      if(e.code==='Tab'&&panel?.isConnected){
        const nodes=[...panel.querySelectorAll('button:not([disabled]):not([tabindex="-1"]),input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]),select:not([disabled]),summary,[tabindex="0"]')].filter(n=>n.getClientRects().length&&!n.closest('.off,.hidden,[inert],[hidden]'));
        if(nodes.length){
          e.preventDefault();this.keyboardFocusActive=true;for(const key in this.keys)this.keys[key]=false;this.mouse.dx=this.mouse.dy=0;if(this.pointerLocked)this.exitPointerLock();
          const current=nodes.indexOf(document.activeElement),selected=nodes.findIndex(n=>n.getAttribute('role')==='tab'&&n.getAttribute('aria-selected')==='true');
          const next=current<0?(e.shiftKey?nodes.length-1:Math.max(0,selected)):(current+(e.shiftKey?-1:1)+nodes.length)%nodes.length;nodes[next].focus();return;
        }
      }
      if (e.target?.closest?.('input,textarea,select,button,summary,[contenteditable="true"]')) return;
      if (!this.keys[e.code]) { this.pressed[e.code] = true; this.pressedShift[e.code] = e.shiftKey; }
      this.keys[e.code] = true;
      if (['Space', 'Tab', 'F6', 'F7', 'Home', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    this._on(window, 'keyup', (e) => { this.keys[e.code] = false; this.released[e.code] = true; });
    this._on(window, 'blur', () => { for (const k in this.keys) this.keys[k] = false; });
    this._on(dom, 'mousemove', (e) => {
      if (!this.enabled||this.#textOwner) return;
      if (this.pointerLocked || !this.wantPointerLock) { this.mouse.dx += e.movementX || 0; this.mouse.dy += e.movementY || 0; }
      // Instrument dragging uses ordinary cursor movement while deliberately unlocked.
      if (this.mouse.buttons & 1) { this.mouse.dragDx += e.movementX || 0; this.mouse.dragDy += e.movementY || 0; }
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
    });
    this._on(dom, 'mousedown', (e) => { if(this.#textOwner)return;if(this.keyboardFocusActive)this.leaveKeyboardFocus();this.mouse.buttons |= (1 << e.button); this.mouse.clicked |= (1 << e.button); });
    this._on(window, 'mouseup', (e) => { this.mouse.buttons &= ~(1 << e.button); });
    this._on(dom, 'wheel', (e) => { if(!this.#textOwner)this.mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    this._on(dom, 'contextmenu', (e) => e.preventDefault());
    this._on(document, 'pointerlockchange', () => { this.pointerLocked = document.pointerLockElement === dom; });
    this._on(window, 'gamepadconnected', (e) => { this.gamepad = e.gamepad.index; });
    this._on(window, 'gamepaddisconnected', () => { this.gamepad = null; });
  }

  requestPointerLock() {
    if (!this.wantPointerLock||this.#textOwner) return;
    // Autostart has no user gesture: wait for the scene click instead of leaving a rejected promise.
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    const fallback = () => {
      try { const p = this.dom.requestPointerLock(); p?.catch?.(() => {}); } catch (_) { /* denied */ }
    };
    try { const p = this.dom.requestPointerLock({ unadjustedMovement: true }); p?.catch?.(fallback); }
    catch (_) { fallback(); }
  }
  exitPointerLock() { if (document.pointerLockElement) document.exitPointerLock(); }
  /** End deliberate HUD interaction. A scene click recaptures the pointer using
   * the normal user gesture; Escape never forces an immediate browser relock. */
  leaveKeyboardFocus(){if(this.#textOwner)return;this.keyboardFocusActive=false;if(this.keyboardFocusPanel?.contains(document.activeElement))document.activeElement.blur();}

  get textFocusActive(){return this.#textOwner!==null;}
  #clearTextTransient(){for(const k in this.keys){if(this.keys[k])this.#blockedTextKeys.add(k);this.keys[k]=false;}for(const map of [this.pressed,this.pressedShift,this.released])for(const k in map)delete map[k];this.mouse.dx=this.mouse.dy=this.mouse.dragDx=this.mouse.dragDy=this.mouse.wheel=this.mouse.buttons=this.mouse.clicked=0;}
  claimTextFocus(owner,panel,{onEscape=null,onKey=null}={}){
    if(!owner||!panel?.isConnected||onEscape!==null&&typeof onEscape!=='function'||onKey!==null&&typeof onKey!=='function')throw new TypeError('Connected text panel and stable owner required');
    if(this.#textOwner)return this.#textOwner===owner&&this.#textPanel===panel;
    this.#textPreviousPanel=this.keyboardFocusPanel;this.#textOwner=owner;this.#textPanel=panel;this.#textEscape=onEscape;this.#textKey=onKey;this.#clearTextTransient();this.keyboardFocusPanel=panel;this.keyboardFocusActive=true;
    if(document.pointerLockElement===this.dom){this.#textUnlockPending=true;this.exitPointerLock();}return true;
  }
  releaseTextFocus(owner){if(this.#textOwner!==owner)return false;this.#clearTextTransient();if(this.#textPanel?.contains(document.activeElement))document.activeElement.blur();this.#textOwner=this.#textPanel=this.#textEscape=this.#textKey=null;this.keyboardFocusPanel=this.#textPreviousPanel?.isConnected?this.#textPreviousPanel:null;this.#textPreviousPanel=null;this.keyboardFocusActive=false;return true;}
  consumeTextUnlock(){const pending=this.#textUnlockPending;this.#textUnlockPending=false;return pending;}

  /** Axis helper: returns -1..1 from two key codes. */
  axis(negCode, posCode) { return this.#textOwner?0:(this.keys[posCode] ? 1 : 0) - (this.keys[negCode] ? 1 : 0); }
  isDown(code) { return !this.#textOwner&&!!this.keys[code]; }
  wasPressed(code) { return !this.#textOwner&&!!this.pressed[code]; }

  /** Gamepad snapshot (standard mapping) or null. */
  getGamepad() {
    if (this.#textOwner||this.gamepad === null || !navigator.getGamepads) return null;
    const gp = navigator.getGamepads()[this.gamepad];
    return gp || null;
  }

  /** Call at the end of each frame. */
  endFrame() {
    this.mouse.dx = 0; this.mouse.dy = 0; this.mouse.wheel = 0; this.mouse.clicked = 0;
    this.mouse.dragDx = 0; this.mouse.dragDy = 0;
    for (const k in this.pressed) delete this.pressed[k];
    for (const k in this.pressedShift) delete this.pressedShift[k];
    for (const k in this.released) delete this.released[k];
  }

  dispose() { if(this.#textOwner)this.releaseTextFocus(this.#textOwner);this.leaveKeyboardFocus();this.#blockedTextKeys.clear();this.keyboardFocusPanel=null;for (const [t, ty, fn, o] of this._listeners) t.removeEventListener(ty, fn, o); }
}
