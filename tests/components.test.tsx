/**
 * Component tests for the dashboard pieces, with the API mocked.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Dashboard from '../src/pages/Dashboard.tsx';
import QueryConsole from '../src/pages/QueryConsole.tsx';
import DataTable from '../src/pages/DataTable.tsx';

const overview = {
  columns: ['total_restaurants', 'avg_rating', 'total_ratings', 'avg_cost_for_two'],
  rows: [[7105, 3.48, 153980, 536]],
};

function mockApi(routes: Record<string, unknown>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const body = routes[path] ?? routes[`${path}`];
    const response = {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(body ?? { columns: [], rows: [] }),
    };
    return response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Dashboard', () => {
  beforeEach(() => {
    mockApi({
      '/api/overview': overview,
      '/api/cuisines': { columns: ['cuisine', 'restaurant_count', 'avg_rating'], rows: [['North Indian', 3237, 3.4]] },
      '/api/cuisines/best': { columns: ['cuisine', 'avg_rating', 'restaurant_count'], rows: [['Biryani', 3.9, 929]] },
      '/api/areas': { columns: ['area', 'restaurant_count', 'avg_rating'], rows: [['Bellandur', 361, 3.5]] },
      '/api/types': { columns: ['restaurant_type', 'restaurant_count', 'avg_rating', 'avg_cost_for_two'], rows: [['Quick Bites', 2840, 3.4, 400]] },
      '/api/rating-bands': { columns: ['rating_band', 'restaurant_count'], rows: [['Under 2.0', 10], ['2.0 - 2.9', 50]] },
      '/api/cost-bands': { columns: ['cost_band', 'restaurant_count', 'avg_rating'], rows: [['Under 500', 5000, 3.4]] },
      '/api/order-modes': { columns: ['online_order', 'table_booking', 'restaurant_count'], rows: [['Yes', 'No', 3000]] },
      '/api/top-restaurants': {
        columns: ['restaurant_name', 'area', 'restaurant_type', 'rating', 'num_ratings', 'avg_cost_for_two'],
        rows: [['Biryani Place', 'Bellandur', 'Casual Dining', 4.5, 42, 500]],
      },
    });
  });

  it('renders the KPI values from the API', async () => {
    render(<Dashboard />);
    expect(await screen.findByText('7,105')).toBeInTheDocument();
    expect(screen.getByText('3.48')).toBeInTheDocument();
    expect(screen.getByText('₹536')).toBeInTheDocument();
  });

  it('renders chart section titles', async () => {
    render(<Dashboard />);
    expect(await screen.findByText('Zomato restaurant analytics')).toBeInTheDocument();
    expect(screen.getByText('Top cuisines')).toBeInTheDocument();
    expect(screen.getByText('Top rated restaurants')).toBeInTheDocument();
    expect(screen.getByText(/North Indian/)).toBeInTheDocument();
  });
});

describe('Query console', () => {
  beforeEach(() => {
    mockApi({
      '/api/queries/templates': {
        templates: [
          { label: 'Overview', hql: 'SELECT 1' },
          { label: 'Top cuisines', hql: 'SELECT 2' },
        ],
      },
    });
  });

  it('loads templates and fills the editor', async () => {
    render(<QueryConsole />);
    expect(await screen.findByText('Overview')).toBeInTheDocument();
    const textarea = screen.getByLabelText(/HiveQL statement/i) as HTMLTextAreaElement;
    await waitFor(() => expect(textarea.value).toBe('SELECT 1'));
  });

  it('runs a query and shows the result table', async () => {
    const fetchMock = mockApi({
      '/api/queries/templates': {
        templates: [{ label: 'Overview', hql: 'SELECT 1 AS n' }],
      },
    });
    render(<QueryConsole />);

    const runButton = await screen.findByRole('button', { name: /Run query/i });
    fetchMock.mockImplementationOnce(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ columns: ['n'], rows: [[42]], rowCount: 1 }),
    }));

    await userEvent.click(runButton);
    expect(await screen.findByText('42')).toBeInTheDocument();
    expect(screen.getByText(/Last run/)).toBeInTheDocument();
  });

  it('shows an error state for a failing query', async () => {
    const fetchMock = mockApi({
      '/api/queries/templates': {
        templates: [{ label: 'Overview', hql: 'SELECT 1' }],
      },
    });
    render(<QueryConsole />);

    const runButton = await screen.findByRole('button', { name: /Run query/i });
    fetchMock.mockImplementationOnce(async () => ({
      ok: false,
      status: 500,
      text: async () => JSON.stringify({ error: 'Internal error', details: 'boom' }),
    }));

    await userEvent.click(runButton);
    expect(await screen.findByText(/Query failed/i)).toBeInTheDocument();
    expect(screen.getByText(/boom/)).toBeInTheDocument();
  });
});

describe('Data table', () => {
  beforeEach(() => {
    mockApi({
      '/api/restaurants': {
        columns: ['id', 'restaurant_name', 'area', 'restaurant_type', 'cuisines', 'rating', 'num_ratings', 'avg_cost_for_two'],
        rows: [
          [1, 'Tasty Biryani', 'Bellandur', 'Casual Dining', 'Biryani, Mughlai', 4.5, 42, 500],
          [2, 'Quick Chai', 'HSR', 'Cafe', 'Beverages', 3.9, 30, 200],
        ],
      },
    });
  });

  it('renders restaurant rows', async () => {
    render(<DataTable />);
    expect(await screen.findByText('Tasty Biryani')).toBeInTheDocument();
    expect(screen.getByText('Quick Chai')).toBeInTheDocument();
  });

  it('filters rows by search input', async () => {
    render(<DataTable />);
    await screen.findByText('Tasty Biryani');
    const search = screen.getByLabelText(/Search restaurants/i);
    await userEvent.type(search, 'quick');
    expect(screen.queryByText('Tasty Biryani')).not.toBeInTheDocument();
    expect(screen.getByText('Quick Chai')).toBeInTheDocument();
  });
});
