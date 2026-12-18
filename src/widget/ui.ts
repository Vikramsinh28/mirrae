import { chooseSize, type ItemSize, type SizeChoice } from './size-choice';
import { createApi, WidgetApiError, type Api, type DoneStatus } from './api';
import { findCartButton, type CartButtonLike } from './cart';
import type { WidgetConfig } from './config';
import { floatingStyle } from './floating-position';
import { HOST_TAG } from './host';
import { directionOf, errorText, STRINGS, type Strings } from './i18n';
import { findInlineAnchor, isProductPage, type AnchorDocument } from './placement';
import { findProductImage, hasProductStructuredData } from './product-image';
import { shareImage } from './share';
import { BUTTON_CSS, MODAL_CSS } from './styles';

type Step = 'photo' | 'working' | 'result';
type PhotoState = 'none' | 'checking' | 'ready';
type ViewName = 'front' | 'side' | 'back';

interface State {
  step: Step;
  consent: boolean;
  photo: PhotoState;
  /** The size the shopper tapped for this item. */
  pickedSize: string | null;
  /** A rough size suggested from the photo, on stores that have a size chart. */
  sizeGuess: string | null;
  previewUrl: string | null;
  photoKey: string | null;
  error: string | null;
  result: DoneStatus | null;
  view: ViewName;
  /** Saving by sharing or downloading was not possible: tell the shopper to press and hold the picture. */
  saveByHand: boolean;
}

const INITIAL_STATE: State = {
  step: 'photo',
  consent: false,
  photo: 'none',
  sizeGuess: null,
  pickedSize: null,
  previewUrl: null,
  photoKey: null,
  error: null,
  result: null,
  view: 'front',
  saveByHand: false,
};

/** An item the page asks to try on, instead of the picture found on the page. */
export interface WidgetItem {
  productId: string;
  /** The sizes this item comes in; the shopper picks one before ordering. */
  sizes?: readonly ItemSize[];
  /** The size the shopper already worked out from their measurements. */
  size?: string | null;
  /** The store suggests a size from the photo, so say so before the shopper picks one. */
  guessesSize?: boolean;
  /**
   * Replaces "Add to cart" on the result, for example "Order on WhatsApp". run() is called inside the click,
   * with the size the order is for (see chooseSize).
   */
  order?: { label: string; run: (choice: SizeChoice) => void };
}

type Child = Node | string | null | false | undefined;

/** Builds an element. Text always goes in as text, never as HTML, so nothing from the page can inject markup. */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string | boolean | ((event: Event) => void)>> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (typeof value === 'function') node.addEventListener(name.slice(2), value);
    else if (value === true) node.setAttribute(name, '');
    else if (value !== false) node.setAttribute(name, String(value));
  }
  for (const child of children) {
    if (child) node.append(child);
  }
  return node;
}

function shadowHost(css: string, color: string): { host: HTMLElement; root: ShadowRoot } {
  const host = document.createElement(HOST_TAG);
  host.style.setProperty('--mirrae-color', color);
  const root = host.attachShadow({ mode: 'open' });
  root.append(el('style', {}, css));
  return { host, root };
}

function emit(name: string, detail: unknown) {
  window.dispatchEvent(new CustomEvent(`mirrae:${name}`, { detail }));
}

export function mountWidget(config: WidgetConfig): { open: (item?: WidgetItem) => void } {
  const strings: Strings = STRINGS[config.locale];
  const dir = directionOf(config.locale);
  const api: Api = createApi({ apiBase: config.apiBase, publicKey: config.publicKey });

  let state: State = INITIAL_STATE;
  let modal: { host: HTMLElement; root: ShadowRoot; body: HTMLElement; dialog: HTMLElement; dispose: () => void } | null = null;
  let opener: Element | null = null;
  let controller: AbortController | null = null;
  let uploadToken = 0;
  let item: WidgetItem | undefined;
  // Only used with rememberPhoto: the last accepted photo and the consent given for it, kept in this tab only.
  let remembered: File | null = null;
  let rememberedGuess: string | null = null;
  // The host page's add-to-cart button, looked up once per open dialog instead of on every re-render
  let cartLookup: { button: CartButtonLike | null } | null = null;
  const getCartButton = (): CartButtonLike | null => {
    cartLookup ??= { button: findCartButton(document, config.cartButton) };
    return cartLookup.button;
  };

  const setState = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    render();
  };

  const messageFor = (error: unknown): string => {
    const known = error instanceof WidgetApiError ? error : new WidgetApiError('GENERIC');
    emit('error', { code: known.code });
    return errorText(strings, { code: known.code, problem: known.problem, retryAfterMs: known.retryAfterMs });
  };

  function revokePreview() {
    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  }

  async function handleFile(file: File) {
    const token = ++uploadToken;
    revokePreview();
    setState({ photo: 'checking', previewUrl: URL.createObjectURL(file), photoKey: null, sizeGuess: null, error: null });
    try {
      const { photoKey, sizeGuess = null } = await api.uploadPhoto(file);
      if (token !== uploadToken) return;
      if (config.rememberPhoto) {
        remembered = file;
        rememberedGuess = sizeGuess;
      }
      setState({ photo: 'ready', photoKey, sizeGuess });
    } catch (error) {
      if (token !== uploadToken) return;
      revokePreview();
      setState({ photo: 'none', previewUrl: null, photoKey: null, error: messageFor(error) });
    }
  }

  async function start() {
    // A remembered photo has no key yet: it is uploaded now, only because a try-on was asked for.
    const savedPhoto = state.photoKey ? null : remembered;
    if (!state.consent || state.photo !== 'ready' || (!state.photoKey && !savedPhoto)) return;

    const productImageUrl = item ? undefined : findProductImage(document, location.href, config.productImage);
    if (!item && !productImageUrl) {
      setState({ error: strings.errors.INVALID_PRODUCT_IMAGE });
      return;
    }

    const run = new AbortController();
    controller = run;
    setState({ step: 'working', error: null });
    try {
      const uploaded = state.photoKey ? null : await api.uploadPhoto(savedPhoto as File);
      const photoKey = state.photoKey ?? (uploaded?.photoKey as string);
      // Closed while the photo was going up: do not start a try-on nobody is waiting for.
      if (run.signal.aborted) return;
      // The first upload may have had no size to offer; take it if this one does.
      if (uploaded?.sizeGuess && !state.sizeGuess) {
        rememberedGuess = uploaded.sizeGuess;
        state = { ...state, sizeGuess: uploaded.sizeGuess };
      }
      const source = item ? { productId: item.productId } : { productImageUrl: productImageUrl as string };
      const { jobId } = await api.startTryOn({ photoKey, ...source, views: config.views });
      const final = await api.waitForResult(jobId, {
        signal: run.signal,
        onUpdate: progress => {
          if (progress.status !== 'done') return;
          if (state.step !== 'result') void api.sendEvent('RESULT_VIEWED');
          setState({ step: 'result', result: progress });
        },
      });
      setState({ step: 'result', result: final });
      emit('result', { frontUrl: final.resultUrl, sideUrl: final.sideUrl, backUrl: final.backUrl });
    } catch (error) {
      if (error instanceof WidgetApiError && error.code === 'ABORTED') return;
      // Front view already on screen: keep it, just stop waiting for the extra views.
      if (state.step === 'result') return;
      const photoUsedUp = error instanceof WidgetApiError && ['JOB_FAILED', 'TIMEOUT'].includes(error.code);
      if (photoUsedUp) revokePreview();
      setState({
        step: 'photo',
        error: messageFor(error),
        ...(photoUsedUp ? { photo: 'none' as const, previewUrl: null, photoKey: null, sizeGuess: null } : {}),
      });
    }
  }

  function closeModal() {
    // A photo is only reused if its owner had agreed to it being used.
    if (!state.consent) remembered = null;
    controller?.abort();
    uploadToken++;
    revokePreview();
    modal?.dispose();
    modal?.host.remove();
    modal = null;
    state = INITIAL_STATE;
    cartLookup = null;
    if (opener instanceof HTMLElement) opener.focus();
  }

  function addToCart(button: CartButtonLike) {
    emit('add-to-cart', {});
    void api.sendEvent('ADD_TO_CART');
    closeModal();
    // Close first: the store may open its own cart drawer, which the overlay must not cover.
    button.click();
  }

  const sizeChoice = () =>
    chooseSize({ sizes: item?.sizes ?? [], picked: state.pickedSize, measured: item?.size, guess: state.sizeGuess });

  function order(action: NonNullable<WidgetItem['order']>) {
    const choice = sizeChoice();
    // An order without a size only means another message back and forth.
    if (item?.sizes?.some(size => !size.soldOut) && !choice.size) {
      setState({ error: strings.pickSizeFirst });
      return;
    }
    emit('order', {});
    void api.sendEvent('ADD_TO_CART');
    // The result stays open, so it is still there when the shopper comes back from the chat.
    action.run(choice);
  }

  async function saveCurrent(url: string, view: ViewName) {
    const outcome = await shareImage(url);
    emit('share', { view, outcome });
    if (outcome === 'manual') setState({ saveByHand: true });
    if (outcome === 'shared' || outcome === 'downloaded') void api.sendEvent('SHARED');
  }

  /** The shopper's own size if they worked it out, else the guess from their photo, clearly marked as one. */
  function sizeLine(): Child {
    if (item?.size) return el('p', { class: 'size' }, strings.yourSize.replace('{size}', item.size));
    if (!state.sizeGuess) return null;
    return el(
      'div',
      { class: 'size', role: 'status' },
      el('strong', {}, strings.sizeGuess.replace('{size}', state.sizeGuess)),
      el('span', {}, strings.sizeGuessHint)
    );
  }

  /** On the result: the item's sizes to pick from, or what we know about the shopper's size. */
  function sizePicker(): Child {
    if (!item?.sizes?.length) return sizeLine();
    const choice = sizeChoice();
    return el(
      'div',
      { class: 'pickers', role: 'group', 'aria-label': strings.pickSize },
      el('p', {}, strings.pickSize),
      el(
        'div',
        {},
        ...item.sizes.map(size =>
          el(
            'button',
            {
              type: 'button',
              'aria-pressed': String(size.label === choice.size),
              disabled: size.soldOut,
              onclick: () => setState({ pickedSize: size.label, error: null }),
            },
            size.label
          )
        )
      ),
      choice.unavailable ? el('span', {}, strings.sizeSoldOut.replace('{size}', choice.unavailable)) : null,
      choice.guessed ? el('span', {}, strings.sizeGuessHint) : null
    );
  }

  function photoStep(): Child[] {
    const fileInput = el('input', {
      type: 'file',
      accept: 'image/*',
      hidden: true,
      onchange: event => {
        const file = (event.target as HTMLInputElement).files?.[0];
        if (file) void handleFile(file);
      },
    });
    const canGo = state.consent && state.photo === 'ready';
    // Say what is missing first: the photo, then the consent. A photo still being checked needs no message.
    const blockedReason = (): string | null => {
      if (state.photo === 'none') return strings.errors.NO_PHOTO;
      if (state.photo === 'checking') return null;
      return state.consent ? null : strings.errors.CONSENT_REQUIRED;
    };

    return [
      el('p', { class: 'tips' }, strings.tips),
      el(
        'div',
        { class: 'drop' },
        state.previewUrl ? el('img', { src: state.previewUrl, alt: '' }) : null,
        state.photo === 'checking'
          ? el('div', { class: 'over', role: 'status' }, el('div', { class: 'spin' }), strings.checkingPhoto)
          : null,
        state.photo === 'none' ? el('div', {}, el('button', { type: 'button', class: 'pick', onclick: () => fileInput.click() }, strings.choosePhoto)) : null
      ),
      fileInput,
      state.photo === 'ready'
        ? el(
            'div',
            {},
            el('div', { class: 'ok', role: 'status' }, `✓ ${strings.photoReady}`),
            el('button', { type: 'button', class: 'pick', onclick: () => fileInput.click() }, strings.changePhoto)
          )
        : null,
      state.photo === 'ready' ? sizeLine() : null,
      state.photo === 'none' && item?.guessesSize && !item.size ? el('p', { class: 'note' }, strings.sizeNotice) : null,
      el(
        'label',
        { class: 'consent' },
        el('input', { type: 'checkbox', checked: state.consent, onchange: event => setState({ consent: (event.target as HTMLInputElement).checked, error: null }) }),
        el('span', {}, config.rememberPhoto ? strings.consentForStore : strings.consent)
      ),
      state.error ? el('p', { class: 'error', role: 'alert' }, state.error) : null,
      el('button', { type: 'button', class: 'go', 'aria-disabled': String(!canGo), onclick: () => (canGo ? void start() : setState({ error: blockedReason() })) }, strings.tryIt),
    ];
  }

  function workingStep(): Child[] {
    return [el('div', { class: 'working', role: 'status' }, el('div', { class: 'spin' }), strings.working)];
  }

  function resultStep(): Child[] {
    const { result } = state;
    if (!result) return [];
    const multi = result.viewCount > 1;
    const views: { name: ViewName; label: string; url?: string }[] = [
      { name: 'front', label: strings.front, url: result.resultUrl },
      { name: 'side', label: strings.side, url: result.sideUrl },
      { name: 'back', label: strings.back, url: result.backUrl },
    ];
    // A view that never arrived is hidden once nothing more is pending.
    const shown = views.filter(view => view.name === 'front' || (multi && (view.url || result.extrasPending)));
    const current = shown.find(view => view.name === state.view && view.url) ?? shown[0];
    // Looked up when the result appears so a product with no usable button simply gets no cart action.
    const orderAction = item?.order;
    const cartButton = item ? null : getCartButton();

    return [
      el('div', { class: 'stage' }, el('img', { src: current.url ?? '', alt: `${strings.title}: ${current.label}` })),
      shown.length > 1
        ? el(
            'div',
            { class: 'thumbs', role: 'group' },
            ...shown.map(view =>
              el(
                'button',
                { type: 'button', class: 'thumb', 'aria-pressed': String(view.name === current.name), disabled: !view.url, onclick: () => setState({ view: view.name }) },
                view.url ? el('img', { src: view.url, alt: '' }) : el('span', { class: 'wait' }, el('span', { class: 'spin' })),
                el('span', { class: 'cap' }, view.label)
              )
            )
          )
        : null,
      result.extrasPending ? el('p', { class: 'note', role: 'status' }, strings.sideBackLoading) : null,
      state.saveByHand ? el('p', { class: 'note', role: 'status' }, strings.saveHint) : null,
      sizePicker(),
      el('p', { class: 'fine' }, strings.disclaimer),
      state.error ? el('p', { class: 'error', role: 'alert' }, state.error) : null,
      orderAction ? el('button', { type: 'button', class: 'go', onclick: () => order(orderAction) }, orderAction.label) : null,
      cartButton
        ? el('button', { type: 'button', class: 'go', onclick: () => addToCart(cartButton) }, strings.addToCart)
        : null,
      el(
        'div',
        { class: 'row' },
        el('button', { type: 'button', class: 'ghost', onclick: () => void saveCurrent(current.url ?? result.resultUrl, current.name) }, strings.saveImage),
        el('button', { type: 'button', class: 'ghost', onclick: () => { revokePreview(); remembered = null; setState({ ...INITIAL_STATE, consent: state.consent }); } }, strings.tryAnother)
      ),
    ];
  }

  function render() {
    if (!modal) return;
    const steps: Record<Step, () => Child[]> = { photo: photoStep, working: workingStep, result: resultStep };
    modal.body.replaceChildren(...steps[state.step]().filter((child): child is Node | string => Boolean(child)));
  }

  function trapFocus(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeModal();
      return;
    }
    if (event.key !== 'Tab' || !modal) return;
    const focusable = Array.from(modal.root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([hidden]), [href]'));
    if (focusable.length === 0) return;
    const active = modal.root.activeElement;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function open(next?: WidgetItem) {
    if (modal) return;
    item = next;
    opener = document.activeElement;
    const { host, root } = shadowHost(MODAL_CSS, config.color);
    const body = el('div', {});
    const dialog = el(
      'div',
      { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'mirrae-title', dir },
      el('div', { class: 'head' }, el('h2', { class: 'title', id: 'mirrae-title' }, strings.title), el('button', { type: 'button', class: 'x', 'aria-label': strings.close, onclick: closeModal }, '×')),
      body
    );
    const overlay = el('div', { class: 'overlay', onmousedown: event => { if (event.target === overlay) closeModal(); } }, dialog);
    root.append(overlay);
    root.addEventListener('keydown', event => trapFocus(event as KeyboardEvent));
    document.body.append(host);

    // A page that overflows sideways makes the layout viewport wider than the screen, which would push a
    // fixed overlay partly off-screen: size the overlay to what the shopper can actually see.
    const viewport = window.visualViewport;
    const fitToScreen = () => {
      if (!viewport) return;
      overlay.style.inset = 'auto';
      overlay.style.left = `${viewport.offsetLeft}px`;
      overlay.style.top = `${viewport.offsetTop}px`;
      overlay.style.width = `${viewport.width}px`;
      overlay.style.height = `${viewport.height}px`;
    };
    fitToScreen();
    viewport?.addEventListener('resize', fitToScreen);
    viewport?.addEventListener('scroll', fitToScreen);
    const dispose = () => {
      viewport?.removeEventListener('resize', fitToScreen);
      viewport?.removeEventListener('scroll', fitToScreen);
    };

    modal = { host, root, body, dialog, dispose };
    state = remembered
      ? { ...INITIAL_STATE, consent: true, photo: 'ready', sizeGuess: rememberedGuess, previewUrl: URL.createObjectURL(remembered) }
      : INITIAL_STATE;
    render();
    root.querySelector<HTMLElement>('.pick, .x')?.focus();
    emit('open', {});
    void api.sendEvent('WIDGET_OPENED');
  }

  if (config.launcher === false) return { open };

  // For the launcher and for stores' own buttons: `open` handed straight to a click listener would otherwise
  // be given the click event as the item to try on.
  const openOnPage = () => open();

  // The launcher button
  const { host: buttonHost, root: buttonRoot } = shadowHost(BUTTON_CSS, config.color);
  const button = el('button', { type: 'button', class: 'btn', onclick: openOnPage }, config.label ?? strings.buttonLabel);
  buttonRoot.append(button);

  const isProduct = () =>
    isProductPage({
      pathname: location.pathname,
      metaContent: name => document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content') ?? undefined,
    });
  const anchorDocument: AnchorDocument<Element> = {
    queryAll: selector => [...document.querySelectorAll(selector)],
    isVisible: element => element.getClientRects().length > 0,
    hasSubmit: form => form.querySelector('button[name="add"], [type="submit"]') !== null,
  };
  const wantsInline = config.placement === 'inline' && !config.target;
  const inlineAnchor = () => (wantsInline && isProduct() ? findInlineAnchor(anchorDocument) : null);

  const placeFloating = () => {
    // Set one property at a time: replacing the whole style attribute would wipe the host's --mirrae-color.
    Object.entries(floatingStyle(config.position, config.offset)).forEach(([property, value]) => buttonHost.style.setProperty(property, value));
    document.body.append(buttonHost);
  };

  const placeInline = (anchor: Element) => {
    Object.keys(floatingStyle(config.position, config.offset)).forEach(property => buttonHost.style.removeProperty(property));
    button.classList.add('inline');
    buttonHost.style.setProperty('display', 'block');
    buttonHost.style.setProperty('width', '100%');
    // So it also takes its own row when the anchor sits in a wrapping flex row or a grid.
    buttonHost.style.setProperty('flex-basis', '100%');
    buttonHost.style.setProperty('grid-column', '1 / -1');
    buttonHost.style.setProperty('margin-top', '12px');
    anchor.after(buttonHost);
  };

  // The floating button only belongs on a product page. On a home or collection page there is nothing to try on,
  // so the shopper would upload a photo for nothing. A merchant who names an image or a target has chosen the spot.
  const isProductContext = () =>
    Boolean(config.productImage) || isProduct() || hasProductStructuredData(document);

  const target = config.target ? document.querySelector(config.target) : null;
  const anchor = inlineAnchor();
  if (target) {
    target.append(buttonHost);
  } else if (anchor) {
    placeInline(anchor);
  } else if (isProductContext()) {
    placeFloating();
    // A theme may draw its product form after this script ran. The floating button is already there for the
    // shopper; once the page has loaded, move it under the form if the form turned up.
    if (wantsInline && isProduct() && document.readyState !== 'complete') {
      window.addEventListener(
        'load',
        () => {
          const lateAnchor = inlineAnchor();
          if (lateAnchor) placeInline(lateAnchor);
        },
        { once: true }
      );
    }
  } else if (document.readyState !== 'complete') {
    // Product data can be written into the page after this script ran: look again once the page has loaded.
    window.addEventListener('load', () => isProductContext() && placeFloating(), { once: true });
  }

  return { open: openOnPage };
}
