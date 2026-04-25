/**
 * fsm.js
 * Tiny declarative finite-state machine.
 *
 * Definition shape:
 *   {
 *     initial: 'IDLE',
 *     states: {
 *       IDLE:      { on: { BEGIN: 'BREATHING' }, onEnter, onExit },
 *       BREATHING: { on: { BREATH_DONE: 'MOOD_CAPTURE', RESET: 'IDLE' } },
 *       ...
 *     }
 *   }
 *
 * Subscribers receive (next, prev, payload, context).
 */

export function createFSM(definition) {
  const { initial, states } = definition;
  const subscribers = new Set();
  const context = {};
  let current = initial;

  function emit(prev, payload) {
    subscribers.forEach((fn) => fn(current, prev, payload, context));
  }

  function safeCall(label, fn, payload) {
    if (typeof fn !== 'function') return;
    try {
      fn(context, payload);
    } catch (err) {
      console.error(`[fsm:${label}]`, err);
      // Surface to global error handlers without breaking the transition.
      setTimeout(() => { throw err; }, 0);
    }
  }

  function send(event, payload) {
    const node = states[current];
    if (!node) return false;
    const target = node.on?.[event];
    if (!target) {
      console.info(`[fsm] ignored event ${event} in state ${current}`);
      return false;
    }
    const prev = current;
    safeCall(`${prev}.onExit`, states[prev].onExit, payload);
    current = target;
    safeCall(`${target}.onEnter`, states[target].onEnter, payload);
    emit(prev, payload);
    return true;
  }

  function subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  }

  return {
    get state() { return current; },
    get context() { return context; },
    send,
    subscribe,
  };
}
