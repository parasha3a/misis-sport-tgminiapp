/** Все HTTP-запросы приложения. Не содержит пользовательского интерфейса. */
export function createApi(initData = '') {
  return async function request(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (initData) headers.set('X-Telegram-Init-Data', initData);
    let response;
    try {
      response = await fetch(url, { ...options, headers });
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw new Error('Не удалось связаться с сервером. Проверьте подключение.');
    }
    let data;
    try { data = await response.json(); }
    catch { throw new Error('Сервер вернул некорректный ответ.'); }
    if (!response.ok) throw new Error(data.error || 'Ошибка сервера. Попробуйте ещё раз.');
    return data;
  };
}
