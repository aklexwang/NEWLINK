import { weatherKindFromCode } from './seoul-weather';

describe('weatherKindFromCode', () => {
  it('maps WMO codes', () => {
    expect(weatherKindFromCode(0)).toBe('clear');
    expect(weatherKindFromCode(1)).toBe('clear');
    expect(weatherKindFromCode(3)).toBe('cloudy');
    expect(weatherKindFromCode(45)).toBe('fog');
    expect(weatherKindFromCode(61)).toBe('rain');
    expect(weatherKindFromCode(81)).toBe('rain');
    expect(weatherKindFromCode(73)).toBe('snow');
    expect(weatherKindFromCode(86)).toBe('snow');
    expect(weatherKindFromCode(95)).toBe('thunder');
  });
  it('이슬비·내리는 양이 거의 없으면 흐림', () => {
    expect(weatherKindFromCode(51)).toBe('cloudy');
    expect(weatherKindFromCode(61, 0)).toBe('cloudy');
    expect(weatherKindFromCode(61, 0.4)).toBe('rain');
  });
});
