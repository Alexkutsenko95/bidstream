import type { AuctionDto, PlaceBidResultDto, UserDto } from '@bidstream/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BidForm } from '../src/components/BidForm';

const seller = { id: 'u-sam', displayName: 'Sam' };
const me: UserDto = { id: 'u-ann', email: 'ann@example.com', displayName: 'Ann' };

const auction: AuctionDto = {
  id: '6bf8da54-31ca-431c-a2c4-e6dd7a74cea6',
  status: 'open',
  currentPriceCents: 5_000,
  bidCount: 3,
  leadingBidder: { id: 'u-bob', displayName: 'Bob' },
  winner: null,
  endsAt: '2099-01-01T00:00:00.000Z',
  closedAt: null,
  nextMinBidCents: 5_500,
  title: 'Camera',
  description: '',
  seller,
  startingPriceCents: 1_000,
  minIncrementCents: 500,
  createdAt: '2026-10-01T09:00:00.000Z',
};

function renderForm(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('BidForm', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('starts at the minimum and offers quick raises', () => {
    renderForm(<BidForm auction={auction} user={me} hasBid={false} />);
    expect(screen.getByLabelText('Your bid')).toHaveValue('55.00');
    expect(screen.getByRole('button', { name: '$60.00' })).toBeInTheDocument();
  });

  it('blocks a bid under the minimum without calling the server', async () => {
    renderForm(<BidForm auction={auction} user={me} hasBid={false} />);
    const input = screen.getByLabelText('Your bid');
    await userEvent.clear(input);
    await userEvent.type(input, '51');
    await userEvent.click(screen.getByRole('button', { name: 'Bid' }));
    expect(await screen.findByText('Bid at least $55.00')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('resends the same Idempotency-Key after a lost connection', async () => {
    const result: PlaceBidResultDto = {
      replayed: true,
      auction: { ...auction, bidCount: 4, currentPriceCents: 5_500, leadingBidder: me },
      bid: {
        id: 'b-4',
        auctionId: auction.id,
        bidder: me,
        amountCents: 5_500,
        seq: 4,
        createdAt: '2026-10-01T09:10:00.000Z',
      },
    };
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse(200, result));

    renderForm(<BidForm auction={auction} user={me} hasBid={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Bid' }));
    expect(await screen.findByText(/could not confirm your bid/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Bid' }));
    expect(await screen.findByText(/already gone through/i)).toBeInTheDocument();

    const keys = fetchMock.mock.calls.map(
      ([, init]) => (init?.headers as Record<string, string>)['Idempotency-Key'],
    );
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('shows the new minimum when someone outbids first', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(409, {
        code: 'BID_TOO_LOW',
        message: 'Your bid is below the current minimum',
        details: { minBidCents: 6_000 },
      }),
    );
    renderForm(<BidForm auction={auction} user={me} hasBid={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Bid' }));
    expect(await screen.findByText('Outbid. The minimum is now $60.00.')).toBeInTheDocument();
  });

  it('asks guests to sign in and sellers to wait', () => {
    const { unmount } = renderForm(<BidForm auction={auction} user={null} hasBid={false} />);
    expect(screen.getByRole('link', { name: 'Sign in to bid' })).toBeInTheDocument();
    unmount();

    renderForm(<BidForm auction={auction} user={{ ...me, id: seller.id }} hasBid={false} />);
    expect(screen.getByText(/this is your auction/i)).toBeInTheDocument();
  });
});
