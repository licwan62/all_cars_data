(() => {
  const mobile = matchMedia("(max-width: 760px)");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  function attachMenu(trigger, dialog) {
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-controls", dialog.id);
    trigger.setAttribute("aria-expanded", "false");
    trigger.onclick = () => {
      if (dialog.open) return dialog.close();
      const box = trigger.getBoundingClientRect();
      dialog.style.setProperty("--menu-top", box.bottom + 8 + "px");
      dialog.style.setProperty("--menu-right", Math.max(12, innerWidth - box.right) + "px");
      trigger.setAttribute("aria-expanded", "true");
      dialog.showModal();
      dialog.scrollTop = 0;
    };
    dialog.addEventListener("click", event => {
      if (event.target.closest("[data-done]")) return dialog.close();
      if (event.target !== dialog) return;
      const b = dialog.getBoundingClientRect();
      if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom) dialog.close();
    });
    dialog.addEventListener("close", () => {
      trigger.setAttribute("aria-expanded", "false");
      if (trigger.isConnected && document.activeElement===document.body) trigger.focus({preventScroll:true});
    });
  }

  function mobileDirectory(trigger, dialog, content) {
    const marker = document.createComment("directory");
    content.before(marker);
    attachMenu(trigger, dialog);
    const move = () => {
      if (dialog.open) dialog.close();
      if (mobile.matches) dialog.append(content);
      else marker.after(content);
    };
    move();
    mobile.addEventListener("change", move);
    content.addEventListener("click", event => {
      if (event.target.closest("[data-label],.pattern-choice") && dialog.open) dialog.close();
    });
    dialog.addEventListener("toggle", () => {
      if (dialog.open) content.querySelector('[aria-pressed=true][data-label],.pattern-choice[aria-pressed=true]')?.scrollIntoView({block:"nearest"});
    });
  }

  function swipe(stage, change, allowed) {
    let start;
    stage.addEventListener("pointerdown", e => {
      if (!e.isPrimary || e.button !== 0 || !allowed() || e.target.closest("button,a")) {
        start = null;
        return;
      }
      start = {id:e.pointerId, x:e.clientX, y:e.clientY};
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener("pointermove", e => {
      if (start?.id !== e.pointerId) return;
      const dx = e.clientX-start.x;
      if (!reduceMotion.matches && Math.abs(dx)>Math.abs(e.clientY-start.y)) {
        stage.style.setProperty("--drag", Math.max(-76, Math.min(76, dx*.55)) + "px");
      }
    });
    function end(e) {
      if (start?.id !== e.pointerId) return;
      const dx = e.clientX-start.x, dy = e.clientY-start.y;
      start = null;
      stage.style.removeProperty("--drag");
      if (e.type === "pointerup" && allowed() && Math.abs(dx) >= 36 && Math.abs(dx)>Math.abs(dy)*1.35) {
        stage.suppressOpen=performance.now()+300;
        change(dx<0 ? 1 : -1);
      }
    }
    for (const event of ["pointerup","lostpointercapture","pointercancel"]) stage.addEventListener(event,end);
    stage.addEventListener("dragstart", e=>e.preventDefault());
    stage.addEventListener("keydown", e => {
      if (!allowed() || !["ArrowLeft","ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      change(e.key==="ArrowRight" ? 1 : -1);
    });
  }
  function reveal(image, direction) {
    if (!direction || reduceMotion.matches) return;
    image.animate([{opacity:.5, transform:"translateX("+direction*26+"px)"},{opacity:1,transform:"translateX(0)"}],
      {duration:190,easing:"cubic-bezier(.2,.7,.3,1)"});
  }
  window.FitUI = {mobile, attachMenu, mobileDirectory, swipe, reveal};
})();
