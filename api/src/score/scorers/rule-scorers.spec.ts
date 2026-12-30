import { CostScoreService } from './cost-score.service';
import { DisasterScoreService } from './disaster-score.service';
import { NightlifeScoreService } from './nightlife-score.service';
import { TransitScoreService } from './transit-score.service';

describe('rule-based scorers', () => {
  const claude = { createJson: jest.fn() };

  it('cost: cheaper rent scores higher, clamped to 1-10', () => {
    const cost = new CostScoreService(claude as never);
    expect(cost.rate(700)).toBe(10);
    expect(cost.rate(1400)).toBe(7.6);
    expect(cost.rate(5000)).toBe(1);
  });

  it('disaster: more declarations score lower', () => {
    const disaster = new DisasterScoreService();
    expect(disaster.rateFromCount(0)).toBe(10);
    expect(disaster.rateFromCount(12)).toBe(8);
    expect(disaster.rateFromCount(80)).toBe(1);
  });

  it('nightlife: no venues is 1, a busy area reaches 10', () => {
    const nightlife = new NightlifeScoreService();
    expect(nightlife.rate([])).toBe(1);
    const busy = Array.from({ length: 20 }, () => ({
      rating: 4.5,
      userRatingCount: 200,
      types: ['bar', 'night_club'],
    }));
    expect(nightlife.rate(busy)).toBe(10);
  });

  it('transit: no stops is 1, rail counts extra', () => {
    const transit = new TransitScoreService();
    expect(transit.rate([])).toBe(1);
    const bus = Array.from({ length: 10 }, () => ({ types: ['bus_stop'] }));
    expect(transit.rate(bus)).toBe(4.5);
    expect(transit.rate([...bus, { types: ['subway_station'] }])).toBe(5.4);
  });

  it('cost: reads the ZIP from a Google formatted address', () => {
    const cost = new CostScoreService(claude as never);
    expect(cost.extractZip('1 Main St, Worcester, MA 01610, USA')).toBe(
      '01610',
    );
    expect(cost.extractZip('Worcester, MA, USA')).toBeUndefined();
  });

  it('cost falls back to a Claude estimate when there is no ZIP', async () => {
    claude.createJson.mockResolvedValueOnce({ rent: 1400 });
    const card = await new CostScoreService(claude as never).score({
      formattedAddress: 'Worcester, MA, USA',
    } as never);
    expect(card.score).toBe(7.6);
    expect(card.summary).toContain('estimated rent ~$1,400/mo');
  });

  it('cost 503s when Claude also fails, nightlife 503s without a key', async () => {
    claude.createJson.mockResolvedValueOnce({ nope: true });
    delete process.env.GOOGLE_GEOCODING_API_KEY;
    const location = {
      formattedAddress: '1 Main St, Worcester, MA',
      latitude: 42.26,
      longitude: -71.8,
      city: 'Worcester',
      stateCode: 'MA',
    } as never;
    await expect(
      new CostScoreService(claude as never).score(location),
    ).rejects.toThrow('Rent data is temporarily unavailable');
    await expect(new NightlifeScoreService().score(location)).rejects.toThrow(
      'Nightlife data is temporarily unavailable',
    );
  });
});
