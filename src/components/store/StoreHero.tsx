import styles from './StoreFront.module.css';
import type { StoreFrontData } from './types';

const STEPS = ['Pick a fit', 'Add your photo', 'See it on you'];

export function StoreHero({ store }: { store: StoreFrontData }) {
  const { config, coverUrl, name } = store;
  const headline = config.headline || name;
  // A banner needs a picture; without one the big type does the job.
  const style = config.heroStyle === 'banner' && !coverUrl ? 'big' : config.heroStyle;

  if (style === 'banner') {
    return (
      <section className={styles.banner}>
        {/* eslint-disable-next-line @next/next/no-img-element -- signed storage links change on every load */}
        <img src={coverUrl ?? ''} alt="" />
        <div className={styles.bannerText}>
          <h1 className={styles.headline}>{headline}</h1>
          {config.tagline && <p className={styles.tagline}>{config.tagline}</p>}
        </div>
      </section>
    );
  }

  return (
    <section className={style === 'minimal' ? styles.heroMinimal : styles.heroBig}>
      {style === 'big' && <span className={styles.sticker} aria-hidden="true">try it on ✦</span>}
      <h1 className={styles.headline}>{headline}</h1>
      {config.tagline && <p className={styles.tagline}>{config.tagline}</p>}
      {style === 'big' && (
        <ol className={styles.steps}>
          {STEPS.map((step, index) => (
            <li key={step}>
              <b>{index + 1}</b>
              {step}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
