'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useStoreImage } from '@/hooks/useStores';
import { CARD_STYLES, FONTS, HERO_STYLES, LANGUAGES, type StoreSettings } from '@/lib/store/config';
import { shrinkImage } from '@/lib/store/shrink-image';
import { resolveTheme, THEME_NAMES, THEMES } from '@/lib/store/themes';
import type { OwnStore, StoreImage } from '@/services/api/stores';

import { ChoiceRow } from './ChoiceRow';
import { CARD_LABELS, FONT_LABELS, HERO_LABELS, LANGUAGE_LABELS, TEXT_FIELDS } from './design-options';

interface DesignFormProps {
  shopId: string;
  store: OwnStore;
  draft: StoreSettings;
  onChange: (change: Partial<StoreSettings>) => void;
}

const SWITCHES = [
  { field: 'showNames', label: 'Show item names' },
  { field: 'showPrices', label: 'Show prices' },
  { field: 'showCategories', label: 'Show category buttons' },
  { field: 'motion', label: 'Animations' },
] as const;

function ColorPicker({ label, value, fallback, onChange }: {
  label: string;
  value: string | null;
  fallback: string;
  onChange: (value: string | null) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        id={`color-${label}`}
        type="color"
        value={value ?? fallback}
        onChange={event => onChange(event.target.value)}
        className="size-9 cursor-pointer rounded-md border bg-transparent"
      />
      <Label htmlFor={`color-${label}`} className="text-xs">{label}</Label>
      {value && (
        <button type="button" onClick={() => onChange(null)} className="text-primary cursor-pointer text-xs underline">
          Reset
        </button>
      )}
    </div>
  );
}

function PicturePicker({ shopId, kind, label, url }: { shopId: string; kind: StoreImage; label: string; url: string | null }) {
  const image = useStoreImage(shopId);

  const choose = async (file: File) => {
    const smaller = await shrinkImage(file, { keepTransparency: kind === 'logo' });
    image.mutate({ kind, file: smaller });
  };

  return (
    <div className="flex items-center gap-3">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed storage links change on every load
        <img src={url} alt="" className="size-14 rounded-md border object-cover" />
      ) : (
        <span className="bg-muted size-14 rounded-md border" aria-hidden="true" />
      )}
      <div className="grid gap-1">
        <span className="text-xs font-medium">{label}</span>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" asChild>
            <label className="cursor-pointer">
              {image.isPending ? 'Saving…' : url ? 'Change' : 'Upload'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={image.isPending}
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void choose(file);
                }}
              />
            </label>
          </Button>
          {url && (
            <Button type="button" variant="ghost" size="sm" onClick={() => image.mutate({ kind, file: null })}>
              Remove
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function StoreDesignForm({ shopId, store, draft, onChange }: DesignFormProps) {
  const colors = resolveTheme(draft);

  return (
    <div className="grid gap-5">
      <ChoiceRow
        label="Colour theme"
        value={draft.theme}
        options={THEME_NAMES.map(name => ({ value: name, label: THEMES[name].label, swatch: [THEMES[name].bg, THEMES[name].accent, THEMES[name].pop] }))}
        // A new theme starts from its own colours.
        onChange={theme => onChange({ theme, accent: null, background: null })}
      />
      <div className="flex flex-wrap gap-4">
        <ColorPicker label="Main colour" value={draft.accent} fallback={colors.accent} onChange={accent => onChange({ accent })} />
        <ColorPicker label="Background" value={draft.background} fallback={colors.bg} onChange={background => onChange({ background })} />
      </div>
      <ChoiceRow label="Headline font" value={draft.font} options={FONTS.map(value => ({ value, label: FONT_LABELS[value] }))} onChange={font => onChange({ font })} />
      <ChoiceRow label="Top of the page" value={draft.heroStyle} options={HERO_STYLES.map(value => ({ value, label: HERO_LABELS[value] }))} onChange={heroStyle => onChange({ heroStyle })} />
      <ChoiceRow label="Card style" value={draft.cardStyle} options={CARD_STYLES.map(value => ({ value, label: CARD_LABELS[value] }))} onChange={cardStyle => onChange({ cardStyle })} />
      <ChoiceRow
        label="Items per row on phones"
        value={draft.mobileColumns}
        options={[{ value: 1 as const, label: 'One, big' }, { value: 2 as const, label: 'Two' }]}
        onChange={mobileColumns => onChange({ mobileColumns })}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <PicturePicker shopId={shopId} kind="logo" label="Logo" url={store.logoUrl} />
        <PicturePicker shopId={shopId} kind="cover" label="Cover photo" url={store.coverUrl} />
      </div>

      {TEXT_FIELDS.map(({ field, label, placeholder, maxLength, hint }) => (
        <div key={field} className="grid gap-1.5">
          <Label htmlFor={`design-${field}`}>{label}</Label>
          <Input id={`design-${field}`} value={draft[field]} placeholder={placeholder} maxLength={maxLength} onChange={event => onChange({ [field]: event.target.value })} />
          {hint && <p className="text-text-muted text-xs">{hint}</p>}
        </div>
      ))}

      <div className="grid gap-3">
        {SWITCHES.map(({ field, label }) => (
          <div key={field} className="flex items-center gap-2">
            <Switch id={`design-${field}`} checked={draft[field]} onCheckedChange={checked => onChange({ [field]: checked })} />
            <Label htmlFor={`design-${field}`} className="text-xs">{label}</Label>
          </div>
        ))}
      </div>

      <ChoiceRow label="Try-on window language" value={draft.language} options={LANGUAGES.map(value => ({ value, label: LANGUAGE_LABELS[value] }))} onChange={language => onChange({ language })} />
      <ChoiceRow
        label="Try-on pictures"
        value={draft.views}
        options={[{ value: 'single' as const, label: 'Front only · 1 credit' }, { value: 'multi' as const, label: 'Front, side, back · 2 credits' }]}
        onChange={views => onChange({ views })}
      />
    </div>
  );
}
