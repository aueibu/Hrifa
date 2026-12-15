import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { render } from '../../../test-utils/render';
import { OnfinthesPage } from './OnfinthesPage';

describe('OnfinthesPage', () => {
  it('renders the One Round 4:5:7 seed, 3x3 square, world size, and top Light suggestion', () => {
    render(<OnfinthesPage />);

    expect(screen.getByRole('heading', { name: 'Onfinthes' })).toBeInTheDocument();
    expect(screen.getAllByText('4:5:7').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('220 Hz').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Audio off').length).toBeGreaterThanOrEqual(1);

    const square = screen.getByTestId('number-square');
    for (const num of ['12', '21', '15', '19', '16', '13', '17', '11', '20']) {
      expect(within(square).getByText(num)).toBeInTheDocument();
    }

    expect(screen.getByText('48')).toBeInTheDocument();
    expect(screen.getByText('121')).toBeInTheDocument();

    const suggestion = screen.getByTestId('top-light-suggestion');
    expect(within(suggestion).getByText('Target 19')).toBeInTheDocument();
    expect(within(suggestion).getByText('12:17:19 (Left col)')).toBeInTheDocument();
  });
});
