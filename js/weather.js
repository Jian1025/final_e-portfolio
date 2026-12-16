/* ============================================================
   Weather App — UAPI Weather API
   Endpoint: https://uapis.cn/api/v1/misc/weather?city=<name>
   ============================================================ */
(function () {
  'use strict';

  var API_URL = 'https://uapis.cn/api/v1/misc/weather';

  var inputEl = document.getElementById('weather-city');
  var searchBtn = document.getElementById('weather-search');
  var statusEl = document.getElementById('weather-status');
  var resultEl = document.getElementById('weather-result');
  var iconEl = document.getElementById('weather-icon');
  var cityEl = document.getElementById('weather-city-name');
  var tempEl = document.getElementById('weather-temp');
  var conditionEl = document.getElementById('weather-condition');
  var unitToggleEl = document.getElementById('weather-unit-toggle');
  var forecastEl = document.getElementById('weather-forecast');

  if (!inputEl || !searchBtn || !statusEl || !resultEl) return;

  /* ---------- UI helpers ---------- */
  function showStatus(message, type) {
    statusEl.textContent = message;
    statusEl.className = 'weather-status' + (type ? ' ' + type : '');
  }

  function hideStatus() {
    statusEl.textContent = '';
    statusEl.className = 'weather-status hidden';
  }

  /* Map the API's numeric weather_icon code to an emoji.
     Falls back to keywords in the Chinese condition text. */
  function iconFor(code, condition) {
    var n = parseInt(code, 10);
    var text = condition || '';

    if (!isNaN(n)) {
      if (n === 100) return '\u2600\uFE0F';            /* 晴 */
      if (n === 101 || n === 103) return '\u26C5';     /* 多云 / 晴间多云 */
      if (n === 102) return '\uD83C\uDF24\uFE0F';      /* 少云 */
      if (n === 104) return '\u2601\uFE0F';            /* 阴 */
      if (n >= 150 && n <= 153) return '\uD83C\uDF19'; /* 夜间 */
      if (n >= 200 && n <= 213) return '\uD83D\uDCA8'; /* 风 */
      if (n >= 300 && n <= 313) {
        if (n === 302 || n === 303 || n === 304) return '\u26C8\uFE0F'; /* 雷阵雨 */
        if (n === 313) return '\uD83C\uDF28\uFE0F';                     /* 冻雨 */
        return '\uD83C\uDF27\uFE0F';                                    /* 雨 */
      }
      if (n >= 400 && n <= 407) {
        if (n === 404 || n === 405 || n === 406) return '\uD83C\uDF28\uFE0F'; /* 雨夹雪 */
        return '\u2744\uFE0F';                                                /* 雪 */
      }
      if (n >= 500 && n <= 515) return '\uD83C\uDF2B\uFE0F'; /* 雾霾 */
      if (n === 900) return '\uD83D\uDD25';                  /* 热 */
      if (n === 901) return '\uD83E\uDD76';                  /* 冷 */
    }

    if (/雷/.test(text)) return '\u26C8\uFE0F';
    if (/雪/.test(text)) return '\u2744\uFE0F';
    if (/雨/.test(text)) return '\uD83C\uDF27\uFE0F';
    if (/雾|霾|沙|尘/.test(text)) return '\uD83C\uDF2B\uFE0F';
    if (/风/.test(text)) return '\uD83D\uDCA8';
    if (/阴/.test(text)) return '\u2601\uFE0F';
    if (/云/.test(text)) return '\u26C5';
    if (/晴/.test(text)) return '\u2600\uFE0F';
    return '\uD83C\uDF21\uFE0F';
  }

  var NOT_FOUND_MSG = "Couldn't find that city \u2014 check the spelling.";

  /* Normalize a city name for comparison: lowercase, drop spaces, and
     ignore common administrative suffixes (市/省/区/县...) so that e.g.
     "北京市" and "北京" are treated as the same name. */
  function normalizeCity(name) {
    return String(name == null ? '' : name)
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/(特别行政区|自治区|自治州|自治县|省|市|区|县)$/, '');
  }

  /* The API fuzzy-matches city names, so a 200 response is NOT proof of a
     real match ("abc" -> 阿, "beijin" -> 北京). Only accept the response
     when the returned city equals what the user typed OR the input is a
     Latin/English city name that the API resolved to a multi-character
     Chinese name (a real transliteration, e.g. "Nanjing" -> "南京市").
     Single-character Chinese returns from a Latin input are almost always
     false matches and are rejected. Never auto-correct the user's input. */
  function cityMatches(input, data) {
    var typed = normalizeCity(input);
    var returned = normalizeCity(data && data.city);
    if (!typed || !returned) return false;

    /* 1. Exact match (Chinese input, or same-language cities like Tokyo). */
    if (typed === returned) return true;

    /* 2. English/Latin input resolved to a Chinese city name.
          "Nanjing" -> "南京市", "Shanghai" -> "上海" are real transliterations.
          Reject single-character returns (e.g. "abc" -> "阿") which are
          almost always false fuzzy matches. */
    var isLatinInput = /^[a-z\u00C0-\u024F\u0100-\u017F\s'-]+$/.test(typed);
    var hasChinese = /[\u4e00-\u9fff]/.test(returned);
    if (isLatinInput && hasChinese && returned.length >= 2) return true;

    return false;
  }

  function showNotFound() {
    resultEl.classList.add('hidden');
    clearForecast();
    showStatus(NOT_FOUND_MSG, 'error');
  }

  /* ---------- Temperature unit toggle (°C / °F) ---------- */
  var UNIT_KEY = 'weather-unit';
  var unit = 'C';           /* 'C' = Celsius, 'F' = Fahrenheit */
  var lastCelsius = null;   /* raw Celsius of the last successful result */
  var lastForecast = null;  /* normalized 3-day forecast of the last success */

  try {
    var savedUnit = window.localStorage.getItem(UNIT_KEY);
    if (savedUnit === 'F' || savedUnit === 'C') unit = savedUnit;
  } catch (e) {
    /* localStorage unavailable — keep the default Celsius */
  }

  function formatTemp(celsius) {
    var symbol = unit === 'F' ? '\u00B0F' : '\u00B0C';
    if (typeof celsius !== 'number' || isNaN(celsius)) return '--' + symbol;
    var value = unit === 'F' ? celsius * 9 / 5 + 32 : celsius;
    return Math.round(value) + symbol;
  }

  function updateUnitToggle() {
    if (!unitToggleEl) return;
    unitToggleEl.textContent = unit === 'F' ? '\u00B0C' : '\u00B0F';
    unitToggleEl.setAttribute(
      'aria-label',
      unit === 'F' ? 'Switch to Celsius' : 'Switch to Fahrenheit'
    );
  }

  /* Repaint the temperatures from the last result, no refetch needed. */
  function applyUnit() {
    updateUnitToggle();
    if (lastCelsius !== null) tempEl.textContent = formatTemp(lastCelsius);
    renderForecast(lastForecast);
  }

  if (unitToggleEl) {
    unitToggleEl.addEventListener('click', function () {
      unit = unit === 'F' ? 'C' : 'F';
      try {
        window.localStorage.setItem(UNIT_KEY, unit);
      } catch (e) {
        /* still applies for this session */
      }
      applyUnit();
    });
  }

  updateUnitToggle();

  function render(data, fallbackCity) {
    iconEl.textContent = iconFor(data.weather_icon, data.weather);
    cityEl.textContent = data.city || fallbackCity;
    var celsius = parseFloat(data.temperature);
    lastCelsius = isNaN(celsius) ? null : celsius;
    tempEl.textContent = formatTemp(lastCelsius);
    conditionEl.textContent = data.weather || 'Unknown';
    resultEl.classList.remove('hidden');
  }

  /* ---------- 3-day forecast ---------- */
  var FORECAST_DAYS = 3;

  /* Pull the first 3 days out of the API's `forecast` array and keep only
     the fields we display, so the cached copy stays small. */
  function normalizeForecast(list) {
    if (!list || !list.length) return [];
    var out = [];
    for (var i = 0; i < list.length && out.length < FORECAST_DAYS; i++) {
      var day = list[i] || {};
      var max = parseFloat(day.temp_max);
      var min = parseFloat(day.temp_min);
      out.push({
        date: day.date || '',
        week: day.week || '',
        condition: day.weather_day || day.weather_night || '',
        tempMax: isNaN(max) ? null : max,
        tempMin: isNaN(min) ? null : min
      });
    }
    return out;
  }

  function shortDate(iso) {
    var parts = String(iso).split('-');
    if (parts.length === 3) return parts[1] + '/' + parts[2];
    return iso;
  }

  function clearForecast() {
    lastForecast = null;
    if (!forecastEl) return;
    forecastEl.innerHTML = '';
    forecastEl.classList.add('hidden');
  }

  function renderForecast(days) {
    if (!forecastEl) return;

    if (!days || !days.length) {
      clearForecast();
      return;
    }

    forecastEl.innerHTML = '';
    days.forEach(function (day) {
      var card = document.createElement('div');
      card.className = 'forecast-day';

      var dateEl = document.createElement('div');
      dateEl.className = 'forecast-date';
      dateEl.textContent = shortDate(day.date);

      var weekEl = document.createElement('div');
      weekEl.className = 'forecast-week';
      weekEl.textContent = day.week;

      var fIconEl = document.createElement('div');
      fIconEl.className = 'forecast-icon';
      fIconEl.setAttribute('aria-hidden', 'true');
      fIconEl.textContent = iconFor(null, day.condition);

      var condEl = document.createElement('div');
      condEl.className = 'forecast-condition';
      condEl.textContent = day.condition || '--';

      var tempsEl = document.createElement('div');
      tempsEl.className = 'forecast-temps';
      tempsEl.setAttribute(
        'aria-label',
        'High ' + formatTemp(day.tempMax) + ', Low ' + formatTemp(day.tempMin)
      );

      var maxEl = document.createElement('span');
      maxEl.className = 'forecast-max';
      maxEl.textContent = '\u2191 ' + formatTemp(day.tempMax);

      var minEl = document.createElement('span');
      minEl.className = 'forecast-min';
      minEl.textContent = '\u2193 ' + formatTemp(day.tempMin);

      tempsEl.appendChild(maxEl);
      tempsEl.appendChild(minEl);

      card.appendChild(dateEl);
      card.appendChild(weekEl);
      card.appendChild(fIconEl);
      card.appendChild(condEl);
      card.appendChild(tempsEl);
      forecastEl.appendChild(card);
    });

    forecastEl.classList.remove('hidden');
  }

  /* ---------- Search ---------- */
  function search() {
    var city = inputEl.value.trim();

    if (!city) {
      resultEl.classList.add('hidden');
      clearForecast();
      showStatus('Enter a city first.', 'error');
      console.log('[weather] empty input — skipped API request');
      return;
    }

    resultEl.classList.add('hidden');
    clearForecast();
    showStatus('Loading\u2026', 'loading');

    var url = API_URL + '?city=' + encodeURIComponent(city) + '&forecast=true';
    console.log('[weather] fetching:', url);

    fetch(url)
      .then(function (res) {
        console.log('[weather] response status:', res.status, res.statusText);
        if (res.status === 404) {
          var notFound = new Error('not found');
          notFound.notFound = true;
          throw notFound;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json().then(function (data) {
          console.log('[weather] response JSON:', data);
          return data;
        });
      })
      .then(function (data) {
        if (!cityMatches(city, data)) {
          console.log('[weather] city mismatch — input:', city, 'returned:', data && data.city);
          showNotFound();
          return;
        }
        console.log('[weather] city matched — rendering');
        hideStatus();
        render(data, city);
        lastForecast = normalizeForecast(data.forecast);
        renderForecast(lastForecast);
      })
      .catch(function (err) {
        console.error('[weather] request failed:', err && err.message, err);
        if (err && err.notFound) {
          showNotFound();
        } else {
          clearForecast();
          showStatus("Couldn't load the weather \u2014 please try again.", 'error');
        }
      });
  }

  searchBtn.addEventListener('click', search);
  inputEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') search();
  });
})();
