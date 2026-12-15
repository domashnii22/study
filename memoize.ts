// ============================================================
// 1. Синхронная мемоизация через WeakMap
// ============================================================

function memoize<T extends object, R>(fn: (arg: T) => R): (arg: T) => R {
  const cache = new WeakMap<T, R>();

  return (arg: T): R => {
    // has() отличает отсутствие записи от сохранённого undefined
    if (cache.has(arg)) {
      console.log('[memoize] Возвращаем результат из кеша');
      return cache.get(arg)!;
    }

    console.log('[memoize] Кеша нет. Вызываем исходную функцию');

    const result = fn(arg);

    cache.set(arg, result);

    return result;
  };
}

// ============================================================
// 2. Асинхронная мемоизация
// Кешируем Promise и удаляем его после rejected,
// чтобы следующий вызов мог повторить операцию.
// ============================================================

function memoizeAsync<T extends object, R>(
  fn: (arg: T) => Promise<R>,
): (arg: T) => Promise<R> {
  const cache = new WeakMap<T, Promise<R>>();

  return (arg: T): Promise<R> => {
    const cached = cache.get(arg);

    if (cached) {
      console.log('[memoizeAsync] Возвращаем Promise из кеша');
      return cached;
    }

    console.log('[memoizeAsync] Создаём новый Promise');

    const request = fn(arg);

    // Promise сохраняется сразу, пока операция ещё выполняется
    cache.set(arg, request);

    request.catch(() => {
      console.log('[memoizeAsync] Ошибка. Удаляем Promise из кеша');

      // Проверяем, что удаляем именно этот Promise
      if (cache.get(arg) === request) {
        cache.delete(arg);
      }
    });

    return request;
  };
}

// ============================================================
// Вспомогательные типы и функции
// ============================================================

type User = {
  id: string;
  name: string;
  permissions: string[];
};

type UserViewModel = {
  id: string;
  name: string;
  isAdmin: boolean;
};

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// ============================================================
// Примеры
// ============================================================

async function main() {
  console.log('\n=== Пример 1. Один объект используется повторно ===\n');

  let viewModelCalls = 0;

  const buildViewModel = memoize((user: User): UserViewModel => {
    viewModelCalls += 1;

    console.log(`[buildViewModel] Вычисление №${viewModelCalls}`);

    return {
      id: user.id,
      name: user.name,
      isAdmin: user.permissions.includes('admin'),
    };
  });

  const user: User = {
    id: '1',
    name: 'Alex',
    permissions: ['admin'],
  };

  const firstViewModel = buildViewModel(user);
  const secondViewModel = buildViewModel(user);

  console.log('Первый результат:', firstViewModel);
  console.log('Второй результат:', secondViewModel);

  console.log(
    'Один и тот же объект результата?',
    firstViewModel === secondViewModel,
  ); // true

  console.log('Количество вычислений:', viewModelCalls); // 1

  console.log('\n=== Пример 2. Новый объект — новый ключ ===\n');

  const anotherUser = { ...user };

  console.log('Одинаковые объекты по ссылке?', user === anotherUser); // false

  buildViewModel(anotherUser);

  console.log('Количество вычислений:', viewModelCalls); // 2

  console.log('\n=== Пример 3. Кеширование undefined ===\n');

  let undefinedCalls = 0;

  const getUndefined = memoize((key: { id: number }): undefined => {
    undefinedCalls += 1;

    console.log(`[getUndefined] Вызов №${undefinedCalls}`);

    return undefined;
  });

  const undefinedKey = { id: 1 };

  console.log('Результат:', getUndefined(undefinedKey));
  console.log('Результат:', getUndefined(undefinedKey));

  console.log('Функция вызвана только один раз?', undefinedCalls === 1); // true

  console.log('\n=== Пример 4. Проблема мутации ключа ===\n');

  const mutableUser: User = {
    id: '2',
    name: 'Max',
    permissions: [],
  };

  const beforeMutation = buildViewModel(mutableUser);

  console.log('До мутации:', beforeMutation);

  mutableUser.name = 'Changed name';

  const afterMutation = buildViewModel(mutableUser);

  console.log('После мутации:', afterMutation);
  console.log('Имя осталось старым?', afterMutation.name === 'Max'); // true

  console.log('Причина: объект тот же, поэтому возвращается старый кеш');

  console.log('\n=== Пример 5. Дедупликация async-запроса ===\n');

  let successfulRequests = 0;

  const loadUser = memoizeAsync(
    async (key: { id: string }): Promise<UserViewModel> => {
      successfulRequests += 1;

      console.log(`[loadUser] Запрос №${successfulRequests} начат`);

      await delay(300);

      console.log(`[loadUser] Запрос №${successfulRequests} завершён`);

      return {
        id: key.id,
        name: 'Alex',
        isAdmin: true,
      };
    },
  );

  const requestKey = { id: '42' };

  const firstRequest = loadUser(requestKey);
  const secondRequest = loadUser(requestKey);

  console.log(
    'Возвращён один и тот же Promise?',
    firstRequest === secondRequest,
  ); // true

  const [firstResult, secondResult] = await Promise.all([
    firstRequest,
    secondRequest,
  ]);

  console.log('Первый результат:', firstResult);
  console.log('Второй результат:', secondResult);

  console.log('Количество реальных запросов:', successfulRequests); // 1

  const cachedResult = await loadUser(requestKey);

  console.log('Результат после завершения:', cachedResult);
  console.log('Запросов по-прежнему:', successfulRequests); // 1

  console.log('\n=== Пример 6. Повтор после rejected Promise ===\n');

  let unstableAttempts = 0;

  const unstableOperation = memoizeAsync(
    async (key: { id: string }): Promise<string> => {
      unstableAttempts += 1;

      console.log(`[unstableOperation] Попытка №${unstableAttempts}`);

      await delay(100);

      if (unstableAttempts === 1) {
        throw new Error('Временная ошибка сети');
      }

      return `Успех для ${key.id} на попытке №${unstableAttempts}`;
    },
  );

  const unstableKey = { id: 'operation-1' };

  try {
    await unstableOperation(unstableKey);
  } catch (error: unknown) {
    console.log('Первый вызов завершился ошибкой:', getErrorMessage(error));
  }

  const retryResult = await unstableOperation(unstableKey);

  console.log('Результат повторного вызова:', retryResult);
  console.log('Всего попыток:', unstableAttempts); // 2

  console.log('\n=== Важное про WeakMap ===\n');

  console.log(`
WeakMap не мешает сборщику мусора удалить объект-ключ.

Но:
- момент сборки мусора не гарантирован;
- WeakMap нельзя перебрать;
- у WeakMap нет size;
- это не TTL- или LRU-кеш;
- если объект остаётся в глобальном состоянии, запись тоже остаётся.
`);
}

main().catch((error: unknown) => {
  console.error('Необработанная ошибка:', error);
});
