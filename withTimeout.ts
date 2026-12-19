class TimeoutError extends Error {
  constructor() {
    super('Operation timed out');
    this.name = 'TimeoutError';
  }
}

async function withTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();

  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        // Просим операцию прекратить работу
        controller.abort();

        // Наружу возвращаем именно TimeoutError
        reject(new TimeoutError());
      }, timeoutMs);
    });

    // Если operation синхронно выбросит ошибку,
    // async-функция вернёт rejected Promise,
    // а finally всё равно очистит таймер.
    const operationPromise = operation(controller.signal);

    return await Promise.race([operationPromise, timeoutPromise]);
  } finally {
    // Очищаем таймер при успехе, ошибке операции и таймауте
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function fakeRequest(signal: AbortSignal, durationMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const requestTimer = setTimeout(() => {
      console.log('Операция завершилась');
      resolve('Данные получены');
    }, durationMs);

    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(requestTimer);

        console.log('Операция получила abort');

        reject(new DOMException('Operation aborted', 'AbortError'));
      },
      { once: true },
    );
  });
}

async function main() {
  console.log('\n=== Успешное завершение ===');

  const result = await withTimeout((signal) => fakeRequest(signal, 100), 500);

  console.log('Результат:', result);
  // Результат: Данные получены

  console.log('\n=== Таймаут ===');

  try {
    await withTimeout((signal) => fakeRequest(signal, 500), 100);
  } catch (error: unknown) {
    if (error instanceof TimeoutError) {
      console.log('Поймали TimeoutError:', error.message);
    } else {
      console.log('Другая ошибка:', error);
    }
  }

  console.log('\n=== Собственная ошибка операции ===');

  try {
    await withTimeout(async () => {
      throw new Error('HTTP 500');
    }, 500);
  } catch (error: unknown) {
    console.log(
      'Ошибка операции сохранилась:',
      error instanceof Error ? error.message : error,
    );
    // Ошибка операции сохранилась: HTTP 500
  }
}

main().catch(console.error);
