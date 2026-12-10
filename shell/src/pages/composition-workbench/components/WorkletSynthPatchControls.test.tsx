import { fireEvent, render, screen } from '@test-utils';
import { describe, expect, it, vi } from 'vitest';
import { MODAL_RATIO_PRESETS, WorkletSynthPatchControls } from './WorkletSynthPatchControls';

describe('WorkletSynthPatchControls modal acoustic geometries', () => {
  it('labels stylized modal presets explicitly as (stylized)', async () => {
    expect(MODAL_RATIO_PRESETS.plate.label).toBe('Square Plate (stylized)');
    expect(MODAL_RATIO_PRESETS.gamelan.label).toBe('Gamelan Bronze (stylized)');

    render(
      <WorkletSynthPatchControls
        busId="trk-1"
        patch={{
          kind: 'modal',
          ratios: [...MODAL_RATIO_PRESETS.plate.ratios],
          decaySec: 1.8,
          damping: 0.45,
          strikeHardness: 0.6,
          inharmonicity: 0,
          exciter: 'mallet',
        }}
        disabled={false}
        prefix=""
        coalescePrefix="trk-1"
        renderRow={(label, control) => (
          <div>
            <span>{label}</span>
            {control}
          </div>
        )}
        onCommitPatch={vi.fn()}
      />
    );

    const geometryInput = screen.getByRole('combobox', { name: 'Modal spectrum' });
    expect(geometryInput).toHaveValue('Square Plate (stylized)');

    fireEvent.click(geometryInput);
    expect(await screen.findByText('Gamelan Bronze (stylized)')).toBeInTheDocument();
  });
});
