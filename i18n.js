/* Мова інтерфейсу: UKR (за замовчуванням) / EN.
   Застосунок пише тексти українською; коли обрано EN, перекладач підміняє
   текст у DOM одразу після рендеру (MutationObserver — до перемальовки екрана). */
(function () {
'use strict';
let lang = 'uk';
try { lang = localStorage.getItem('mojeavto.lang') === 'en' ? 'en' : 'uk'; } catch (e) {}
window.LANG = lang;
window.LOC = () => (lang === 'en' ? 'en-GB' : 'uk-UA');
window.setLang = l => { try { localStorage.setItem('mojeavto.lang', l); } catch (e) {} location.reload(); };
document.documentElement.lang = lang === 'en' ? 'en' : 'uk';
/* Тема: system (як у системі) / light / dark */
window.THEME = () => { try { const t = localStorage.getItem('carlog.theme'); return t === 'light' || t === 'dark' ? t : 'system'; } catch (e) { return 'system'; } };
window.applyTheme = t => { const r = document.documentElement;
  if (t === 'light' || t === 'dark') { r.dataset.theme = t; r.style.colorScheme = t; } else { delete r.dataset.theme; r.style.colorScheme = ''; } };
window.setTheme = t => { try { t === 'system' ? localStorage.removeItem('carlog.theme') : localStorage.setItem('carlog.theme', t); } catch (e) {} window.applyTheme(t); };
window.applyTheme(window.THEME());
if (lang !== 'en') return;

/* ---------- точні фрази ---------- */
const EN = {
  // навігація, заголовки
  'Моє авто': 'My car', 'Авто': 'Car', 'Сервіс': 'Service', 'Пальне': 'Fuel', 'Догляд': 'Care', 'Обслуговування': 'Maintenance', 'Різне': 'Other',
  'Розділи': 'Sections', 'Змінити авто': 'Switch car', 'Налаштування': 'Settings', 'Документи': 'Documents',
  'Мої авто': 'My cars', 'Статистика': 'Statistics', 'Статистика за рік': 'Statistics for the year', 'Хронологія': 'Timeline',
  'Витрати за весь час': 'All-time expenses', 'Пробіг по роках': 'Mileage by year', 'Наступне ТО': 'Next service', 'Наступне планове ТО': 'Next scheduled service',
  'Рекомендації СТО': 'Garage recommendations', 'Розвал-сходження': 'Wheel alignment', 'Історія обслуговування': 'Service history',
  'Інтервал ТО': 'Service interval', 'Регламент ТО': 'Service schedule', 'Хронологія заправок': 'Refuel history',
  'Шини': 'Tyres', 'Мийки': 'Car washes', 'Історія шин': 'Tyre history', 'Галерея': 'Gallery', 'Обкладинка': 'Cover photo',
  'Валюта': 'Currency', 'Мова': 'Language', 'Українська': 'Українська', 'Оберіть авто': 'Choose a car', 'По роках': 'By year',

  // кнопки та дії
  '+ Додати': '+ Add', 'Додати': 'Add', '+ Витрата': '+ Expense', '+ Заправка': '+ Refuel', '+ Документ': '+ Document',
  '+ Записати ТО': '+ Log service', 'Записати ТО': 'Log service', '+ Додати авто': '+ Add car', '+ Додати фото': '+ Add photo',
  '+ Додати роботу': '+ Add task', '+ Позиція': '+ Item', '+ Прикріпити фото або PDF': '+ Attach photo or PDF',
  'Зберегти': 'Save', 'Скасувати': 'Cancel', 'Закрити': 'Close', 'Видалити': 'Delete', 'Редагувати': 'Edit', 'Прибрати': 'Remove',
  'Зрозуміло': 'Got it', 'Готово': 'Done', 'Згорнути': 'Show less', 'Замінити': 'Replace', 'Замінити фото': 'Replace photo',
  'Перевзути': 'Swap tyres', 'Оновити пробіг': 'Update mileage', 'Оновити термін': 'Renew', 'Змінити порядок': 'Reorder',
  'Відновити': 'Restore', 'Встановити на авто': 'Mount on the car', 'Встановити шини': 'Mount tyres', 'Встановити': 'Install', 'Вказати': 'Set', 'Нагадати завтра': 'Remind me tomorrow',
  'Виправити пробіг': 'Correct mileage', 'Позначити виконаним': 'Mark as done', 'Повернути у відкриті': 'Move back to open',
  'Виконано — зняти позначку': 'Done — undo', 'Скопіювати VIN': 'Copy VIN', 'Відкріпити': 'Detach', 'Видалити цей файл?': 'Delete this file?', 'Видалити файл': 'Delete file',
  'Наступне фото': 'Next photo', 'Попереднє фото': 'Previous photo', 'Перемістити раніше': 'Move earlier', 'Перемістити далі': 'Move later',
  'Видалити це фото': 'Delete this photo', 'Видалити це авто': 'Delete this car', 'Редагувати авто': 'Edit car',
  'Пошук по історії': 'Search history', 'Додати шини': 'Add tyres', 'Видалити цей запис?': 'Delete this record?',
  'Нові шини замість поточних': 'New tyres instead of current', 'Замінити комплект на зберіганні': 'Replace the stored set',
  'Другий комплект': 'Second set', 'Встановлені зараз': 'Currently fitted', 'Встановити застосунок': 'Install the app',
  'Встановити на iPhone': 'Install on iPhone', 'Натисни, щоб додати фото': 'Tap to add a photo', 'Усі роки': 'All years',

  // поля форм
  'Дата': 'Date', 'Сума': 'Amount', 'Сума, €': 'Amount, €', 'Пробіг': 'Mileage', 'Пробіг, км': 'Mileage, km', 'Пробіг, км *': 'Mileage, km *',
  'Номер': 'Number', 'Назва': 'Name', 'Де': 'Where', 'Ким': 'By', 'Чек': 'Receipt', 'Чек ✓': 'Receipt ✓', '1. Накладна': '1. Invoice', '2. Ще сторінка': '2. Another page', 'Фото або PDF': 'Photo or PDF', 'PDF ✓': 'PDF ✓', 'Фото ✓': 'Photo ✓',
  'Додай фото або PDF накладної — поля заповняться самі. Друге поле — для другої сторінки чи ще одного рахунку. Потім перевір і збережи.': 'Add a photo or PDF of the invoice — the fields fill in automatically. The second slot is for another page or a second invoice. Then check and save.',
  'Розпізнаю накладну… (до хвилини)': 'Reading the invoice… (up to a minute)', 'Розпізнаю… (до хвилини)': 'Reading… (up to a minute)', '1. Документ': '1. Document', 'Файл не зберігся': 'The file was not saved', 'Додай фото або PDF документа — поля заповняться самі. Друге поле — для зворотного боку чи ще однієї сторінки. Потім перевір і збережи.': 'Add a photo or PDF of the document — the fields fill in automatically. The second slot is for the back side or another page. Then check and save.', 'Не вдалося прочитати файл — заповни поля вручну.': 'Could not read the file — fill in the fields manually.', 'Накладна не збереглась': 'Invoice was not saved', 'Одометр ✓': 'Odometer ✓', 'Вік': 'Age', 'Рік': 'Year', 'Розмір': 'Size',
  'Статус': 'Status', 'Двигун': 'Engine', 'Марка': 'Make', 'Модель': 'Model', 'Марка, модель': 'Make, model', 'Сезон': 'Season',
  'Літри': 'Litres', 'Літрів': 'Litres', 'Файли': 'Files', 'Файл': 'File', 'Фото': 'Photo', 'Ціна': 'Price', 'Ціна, €': 'Price, €', 'Назва автомийки': 'Car wash name', 'Назва шиномонтажу': 'Tyre shop name', 'Вартість заміни, €': 'Swap cost, €', 'Артикул': 'Part no.',
  'Рахунок': 'Invoice', 'Рахунок №': 'Invoice #', 'Позиції': 'Items', 'Нотатки': 'Notes', 'Примітки': 'Notes', 'Примітка': 'Note',
  'Примітка:': 'Note:', 'Категорія': 'Category', 'Тип робіт': 'Type of work', 'Кожні, км': 'Every, km', 'Або кожні, міс': 'Or every, months',
  'Свій інтервал': 'Custom interval', 'Ціна за л, €': 'Price per L, €', 'Вартість, €': 'Cost, €', 'Шиномонтаж, €': 'Tyre fitting, €',
  'Вартість комплекту, €': 'Set price, €', 'Діє до': 'Valid until', 'Видано': 'Issued', 'Видано / з': 'Issued / from',
  'Ким видано / компанія': 'Issued by / company', 'Скани / фото': 'Scans / photos', 'Тип двигуна': 'Engine type',
  'Об’єм двигуна': 'Engine size', "Об'єм бака": 'Tank capacity', 'Об’єм бака': 'Tank capacity', 'Пробіг при встановленні': 'Mileage when fitted',
  'DOT (тиждень+рік)': 'DOT (week+year)', 'Що купив / зробив': 'What you bought / did', 'Що робили': 'What was done', 'Зберігаю…': 'Saving…', 'Фото не завантажилось — додай його пізніше': 'The photo did not upload — add it later', 'Ремонт проколу, балансування…': 'Puncture repair, balancing…',
  'Де робили': 'Where', 'Що зробити': 'What to do', 'Що треба зробити': 'What needs doing', 'Рекомендація': 'Recommendation',
  'Заправив до повного бака': 'Filled the tank up', 'Вже проїхав на них, км': 'Already driven on them, km',
  'Ключові слова для автопозначення (через кому)': 'Keywords for auto-marking (comma separated)', 'Дані': 'Data',
  'Двірники, ароматизатор, тримач…': 'Wipers, air freshener, phone holder…', 'Напр. 60': 'E.g. 60',
  'Напр. Страховка, Техогляд': 'E.g. Insurance, Inspection', 'Гараж, шиномонтаж…': 'Garage, tyre shop…',
  'Пошук: фільтр салону, EKF118A, ланцюг…': 'Search: cabin filter, EKF118A, chain…', '1. Чек': '1. Receipt', '1. Чек / колонка': '1. Receipt / pump', '2. Приборна панель': '2. Dashboard',
  'Приборна панель': 'Dashboard', '2. Одометр': '2. Odometer', 'Одометр': 'Odometer', 'Ввести вручну': 'Enter manually', '← Заповнити з фото': '← Fill from photos', 'З фото': 'From photos', 'Додати фото': 'Add photos', 'Фото': 'Photo',
  'Сфотографуй чек або табло колонки й одометр — поля заповняться самі. Потім перевір і збережи.': 'Take photos of the receipt or the pump display and the odometer — the fields fill in automatically. Then check and save.',

  // значення, мітки
  'ТО': 'Service', 'СТО': 'Garage', 'АЗС': 'Fuel', 'Інше': 'Other', 'Разом': 'Total', 'Всього': 'Total', 'Архів': 'Archive',
  'Через': 'In', 'Прострочено на': 'Overdue by', 'Знайдено:': 'Found:', 'Де зберігаються': 'Stored at', 'Комплект на зберіганні': 'Stored set', 'Прибрати фото з обкладинки?': 'Remove the cover photo?', 'Видалити це фото з галереї?': 'Delete this photo from the gallery?', 'Мийка': 'Car wash', 'Автомийка': 'Car wash', 'Шиномонтаж': 'Tyre fitting', 'Комплексна': 'Full', 'Зовнішня': 'Exterior',
  'Планове': 'Scheduled', 'Непланове': 'Unscheduled', 'Тюнінг': 'Tuning', 'Планове ТО': 'Scheduled service', 'Непланове ТО': 'Unscheduled service',
  'Літні': 'Summer', 'Зимові': 'Winter', 'Всесезонні': 'All-season', 'літні': 'summer', 'зимові': 'winter', 'всесезонні': 'all-season',
  'Бензин': 'Petrol', 'Дизель': 'Diesel', 'Гібрид': 'Hybrid', 'Електро': 'Electric', 'Газ (LPG)': 'Gas (LPG)',
  'Остання': 'Last', 'Останній': 'Last', 'Документ': 'Document', 'Вартість': 'Cost', 'Накладна': 'Invoice', 'Накладні': 'Invoices',
  'Страховка': 'Insurance', 'Техогляд': 'Inspection', 'Дорожній податок': 'Road tax', 'Встановлено': 'Fitted', 'Вперше': 'First fitted',
  'Пробіг на них': 'Driven on them', 'На зберіганні': 'In storage', 'Замінені': 'Replaced', 'Нові шини': 'New tyres',
  'Перевзуто': 'Tyres swapped', 'Перевзування шин': 'Tyre swap', 'Заміна гуми на зимову': 'Switch to winter tyres', 'Заміна гуми на літню': 'Switch to summer tyres',
  'Нова мийка': 'New car wash', 'Нова заправка': 'New refuel', 'Нова витрата': 'New expense', 'Новий документ': 'New document',
  'Новий запис ТО': 'New service record', 'Нова робота': 'New task', 'Нова рекомендація': 'New recommendation', 'Нове авто': 'New car',
  'Дані авто': 'Car details', 'Переглянути історію розвал-сходження': 'View alignment history', 'Історія розвалів': 'Alignment history', 'від попередньої заправки': 'since the previous refuel', 'Повний бак': 'Full tank', 'Ціна за літр': 'Price per litre', 'Джерело': 'Source', 'Так': 'Yes', 'Ні': 'No', 'Витрата пального': 'Fuel consumption', 'Витрата пального:': 'Fuel consumption:',
  'Вартість кілометру': 'Cost per km', 'Вартість кілометру:': 'Cost per km:', 'Кілометри за рік': 'Kilometres per year',
  'Середня витрата': 'Average consumption', 'Пальне на 1 км': 'Fuel per km', 'Запас ходу (повний бак)': 'Range (full tank)',
  'Що настане раніше — кілометри чи місяці.': 'Whichever comes first — kilometres or months.',
  'витрата —': 'consumption —', 'вкажи DOT-код': 'enter the DOT code', 'Виконано': 'Done', 'Виконано з регламенту': 'Done from the schedule',
  'Які роботи?': 'What work?', 'Яка витрата?': 'What expense?', 'Різне · Двірники': 'Other · Wipers',
  'Масло + масляний фільтр': 'Oil + oil filter', 'Повітряний фільтр': 'Air filter', 'Фільтр салону': 'Cabin filter',
  'масло й масляний фільтр': 'oil and oil filter', 'повітряний фільтр': 'air filter', 'фільтр салону': 'cabin filter', 'салонний фільтр': 'cabin filter',
  'масляний фільтр': 'oil filter', 'моторне масло': 'engine oil', 'масло': 'oil', 'Роботи': 'Labour',
  'масло та всі фільтри: масляний, повітряний і салонний': 'oil and all filters: oil, air and cabin',
  'замінити масло й масляний фільтр': 'replace oil and oil filter', 'замінити повітряний фільтр та фільтр салону': 'replace air filter and cabin filter',
  'сьогодні': 'today', 'менше місяця': 'less than a month', 'км': 'km', 'л/100 км': 'L/100 km', 'дн.': 'days', 'міс': 'mo', 'за 1 000 км': 'over 1,000 km', 'зараз': 'now',
  'бензин': 'petrol', 'дизель': 'diesel', 'гібрид': 'hybrid', 'електро': 'electric', 'газ (lpg)': 'gas (LPG)',
  'Гараж': 'Garage', 'Фото авто': 'Car photo', 'Запис ТО': 'Service record', 'Вручну': 'Manual', 'без №': 'no #',
  '· немає дати': '· no date', 'інший комплект': 'other set', 'поточні': 'current', 'Скоро планове ТО': 'Scheduled service soon',
  'Планове ТО прострочено': 'Scheduled service overdue', 'Прострочено': 'Overdue', 'Залишилось': 'Remaining',
  'Немає записів': 'No records', 'Фото ще немає.': 'No photos yet.', 'Відкритих рекомендацій немає.': 'No open recommendations.',
  'Зараз стоять': 'Currently fitted', 'Заправка': 'Refuel', 'Заправки': 'Refuels',

  // валюти
  'Євро': 'Euro', 'Гривня': 'Hryvnia', 'Злотий': 'Złoty', 'Долар США': 'US dollar', 'Фунт стерлінгів': 'Pound sterling',
  'Чеська крона': 'Czech koruna', 'Румунський лей': 'Romanian leu', 'Форинт': 'Forint', 'Молдовський лей': 'Moldovan leu', 'Ларі': 'Lari',
  'Турецька ліра': 'Turkish lira', 'Швейцарський франк': 'Swiss franc', 'Шведська крона': 'Swedish krona', 'Норвезька крона': 'Norwegian krone',
  'Данська крона': 'Danish krone', 'Дирхам ОАЕ': 'UAE dirham',

  // тости
  'Збережено': 'Saved', 'Видалено': 'Deleted', 'Валюту змінено': 'Currency changed', 'Пробіг оновлено': 'Mileage updated',
  'Пробіг виправлено': 'Mileage corrected', 'Email скопійовано — встав його в пошті': 'Email copied — paste it in your mail app', 'Порядок збережено': 'Order saved', 'VIN скопійовано': 'VIN copied',
  'Фото додано': 'Photo added', 'Фото видалено': 'Photo deleted', 'Обкладинку прибрано': 'Cover photo removed',
  'Фото додано, фон підібрано під нього': 'Photo added, background matched to it', 'Шини збережено': 'Tyres saved', 'Шини видалено': 'Tyres deleted',
  'Нові шини встановлено': 'New tyres fitted', 'Комплект замінено': 'Set replaced', 'Документ видалено': 'Document deleted',
  'Запис видалено': 'Record deleted', 'Позначено як виконане': 'Marked as done', 'Повернуто у відкриті': 'Moved back to open',
  'Розвал-сходження записано': 'Wheel alignment saved', 'Відновлено': 'Restored', 'Відновлюю…': 'Restoring…', 'Завантажую…': 'Uploading…',
  'Завантажую фото…': 'Uploading photo…', 'Завантажую дані…': 'Loading data…', 'Чек не зберігся': 'Receipt was not saved',
  'Не вдалося завантажити': 'Upload failed', 'Не вдалося завантажити фото': 'Photo upload failed', 'Мийку записано': 'Car wash saved',
  'Не вдалося зберегти, спробуй ще раз': 'Could not save, please try again', 'Базу заповнено — видали старі записи': 'Storage is full — delete old records',
  'Немає прав на зміни в цій базі': 'No permission to change this database', 'Це не файл резервної копії': 'This is not a backup file',
  'Розпізнаю фото… (до хвилини)': 'Reading photos… (up to a minute)', 'Не вдалося розпізнати — заповни поля вручну.': 'Could not read it — fill in the fields manually.',
  'Розпізнавання не дозволено — заповни поля вручну.': 'Recognition is not allowed — fill in the fields manually.',
  'Забагато запитів, спробуй трохи пізніше або заповни вручну.': 'Too many requests, try again later or fill in manually.',
  'Перевір поля й натисни «Зберегти».': 'Check the fields and tap “Save”.',

  // помилки валідації
  'Вкажи пробіг': 'Enter the mileage', 'Вкажи суму': 'Enter the amount', 'Вкажи дату': 'Enter the date', 'Вкажи літри або суму': 'Enter litres or amount',
  'Вкажи назву документа': 'Enter the document name', 'Вкажи, до якої дати діє': 'Enter the expiry date', 'Опиши роботу': 'Describe the work',
  'Вкажи кілометри або місяці': 'Enter kilometres or months', 'Вкажи інтервал від 1 000 км': 'Enter an interval of at least 1,000 km',
  'Вкажи об’єм від 10 до 200 л': 'Enter a capacity from 10 to 200 L', 'Дата не може бути в майбутньому': 'The date can’t be in the future',
  'Дата «Діє до» раніше за дату видачі': '“Valid until” is earlier than the issue date', 'Заправка з таким пробігом уже є': 'A refuel with this mileage already exists',
  'Обери, які роботи: планове, непланове чи тюнінг': 'Choose the type of work: scheduled, unscheduled or tuning',
  'Можна змінити лише останній запис. Попередні вже зафіксовані.': 'Only the latest entry can be changed. Earlier ones are fixed.',
  'Не вдалося показати PDF.': 'Could not display the PDF.', 'Не вдалося відкрити файл.': 'Could not open the file.',
  'Не схоже на коректні дані. Скопіюй блок повністю.': 'This doesn’t look like valid data. Copy the whole block.',

  // підказки й пояснення
  'Тільки змінює знак у сумах — самі числа не перераховуються.': 'Only changes the symbol in amounts — the numbers are not converted.',
  'Додай обидва фото — я заповню поля сам. Перевір і збережи.': 'Add both photos — the fields will be filled in automatically. Check and save.',
  'На початку року, поки даних мало, на головній показується минулий рік.': 'At the start of the year, while there is little data, the home screen shows the previous year.',
  'DOT — останні 4 цифри на боковині шини: 2422 = 24-й тиждень 2022 року.': 'DOT — the last 4 digits on the tyre sidewall: 2422 = week 24 of 2022.',
  '4 цифри: тиждень і рік, напр. 2422': '4 digits: week and year, e.g. 2422',
  'Середня витрата рахується між першою й останньою заправкою до повного бака.': 'Average consumption is calculated between the first and last full-tank refuels.',
  'Найкраще — фото збоку або спереду на однотонному фоні: картка сама підбере колір.': 'Best: a side or front photo on a plain background — the card will match its colour.',
  'Познач, щоб «Наступні роботи» перерахувались. Для нових позицій ставиться автоматично.': 'Tick to recalculate upcoming work. New items are ticked automatically.',
  'Додай документ — страховку, техогляд, дорожній податок чи будь-який інший. Назву вкажеш сам.': 'Add a document — insurance, inspection, road tax or anything else. You choose the name.',
  'Додай перше ТО, щоб порахувати наступне.': 'Add your first service to calculate the next one.',
  'Додай своє авто, а потім перший запис ТО.': 'Add your car, then your first service record.',
  'Ще немає жодного авто': 'No cars yet',
  'Відкритих рекомендацій немає. Тут з’являться поради з СТО.': 'No open recommendations. Garage advice will appear here.',
  'Записів ще немає. Додай перше ТО — тут з’явиться вся історія обслуговування.': 'No records yet. Add your first service — the full service history will appear here.',
  'Додай страховку, MOT чи Road tax — тут буде видно, скільки днів лишилось до кінця терміну.': 'Add insurance, MOT or road tax — you will see how many days are left until each expires.',
  'Пробіг за кожен рік порахується сам. Оновлюй пробіг і вказуй його в ТО та заправках — тут з’являться роки.': 'Mileage per year is calculated automatically. Update the mileage and enter it with services and refuels — the years will appear here.',
  'Тут буде видно, скільки всього пішло на авто — по категоріях: ТО, пальне, шини, документи. Витрати додаються в «Хронології» вище.': 'Here you will see how much the car has cost in total — by category: service, fuel, tyres, documents. Add them in the Timeline above.',
  '+ Документ': '+ Document',
  'Перший рік рахується від дати купівлі (вказується в «Дані авто») або від першого запису пробігу — під сумою вказано, з якої дати.': 'The first year counts from the purchase date (set in Car details) or from the first mileage record — the start date is shown under the total.',
  'Дата купівлі': 'Purchase date', 'Пробіг при купівлі, км': 'Mileage at purchase, km', 'Куплено': 'Bought', 'Купівля': 'Purchase',
  'Вкажи пробіг при купівлі': 'Enter the mileage at purchase', 'Вкажи дату купівлі': 'Enter the purchase date', 'Пізніші записи мають менший пробіг — перевір число': 'Later records have lower mileage — check the number',
  'Паркінг': 'Parking', 'Дороги': 'Tolls', 'Плата за дорогу': 'Road toll', 'Плата за дороги': 'Road tolls', 'Дорога / ділянка': 'Road / section', 'Платна траса, міст, віньєтка…': 'Toll road, bridge, vignette…',
  'Записуй платні траси, мости й віньєтки — тут буде видно, скільки йде на дороги. Записи потраплять і в хронологію.': 'Log toll roads, bridges and vignettes — you will see how much goes on roads. Entries also appear in the timeline.', 'Паркінг біля роботи, аеропорт…': 'Parking near work, airport…',
  'Записуй оплату паркінгу — тут буде видно, скільки на нього йде. Записи потраплять і в хронологію.': 'Log parking payments — you will see how much goes on it. Entries also appear in the timeline.',
  'Журнал ТО та ремонтів': 'Service & repair log', 'Фіксуй кожну заміну мастила, фільтрів та ремонти. Додаток нагадає, коли час на наступний сервіс.': 'Log every oil and filter change and every repair. The app will remind you when the next service is due.',
  'Контроль витрат на пальне': 'Fuel cost control', 'Записуй кожну заправку, відстежуй середній розхід та динаміку цін. Заощаджуй розумно.': 'Log every refuel, track average consumption and price trends. Save wisely.',
  'Догляд та регулярні потреби': 'Care and routine needs', 'Плануй автомийки, хімчистку, заміну шин, страхування та регулярний огляд, щоб авто завжди було як нове.': 'Plan car washes, interior cleaning, tyre changes, insurance and regular checks to keep your car like new.',
  'Витрати, штрафи та нагадування': 'Costs, fines and reminders', 'Тут збираються паркування, штрафи, плата за дороги, документи, корисні нотатки та аналітика витрат.': 'Parking, fines, road tolls, documents, useful notes and cost analytics are collected here.',
  'Ціна пального': 'Fuel price', 'Після двох заправок з ціною за літр тут з’явиться графік, як змінюється ціна.': 'After two refuels with a price per litre, a chart of price changes will appear here.', 'Остання': 'Latest', 'Мін.': 'Min', 'Макс.': 'Max', 'Середня': 'Average', 'Графік ціни пального': 'Fuel price chart',
  'Акаунт': 'Account', 'Увійти': 'Sign in', 'Увійшов': 'Signed in', 'Немає мережі — зміни відправляться пізніше': 'Offline — changes will be sent later', 'Не вдалося синхронізувати — спробую ще раз': 'Sync failed — will retry', 'Усе збережено в хмарі': 'Everything is saved in the cloud', "Увійди, щоб дані зберігались у хмарі й були однакові на телефоні, комп'ютері та в сім'ї. Усе, що вже є на цьому пристрої, перенесеться автоматично.": 'Sign in to keep your data in the cloud, the same on your phone, computer and family devices. Everything already on this device will be moved automatically.', 'Увійти через Google': 'Sign in with Google', 'Відкриваю Google…': 'Opening Google…', 'Не вдалося почати вхід': "Couldn't start sign-in", 'Пошта': 'Email', 'Синхронізація': 'Sync', 'Дані зберігаються в хмарі й оновлюються на всіх пристроях, де ти увійшов цим акаунтом. Фото й накладні також синхронізуються.': 'Your data is stored in the cloud and updated on every device signed in with this account. Photos and invoices sync too.', 'Вийти': 'Sign out', 'Ще не всі зміни відправлені в хмару — після виходу вони пропадуть. Вийти?': 'Some changes are not in the cloud yet — they will be lost. Sign out?', 'Вийти з акаунта? Дані залишаться в хмарі, а з цього пристрою зникнуть.': 'Sign out? Your data stays in the cloud and will be removed from this device.', 'Дані': 'Data', 'Політика конфіденційності': 'Privacy policy', 'Входячи, ти погоджуєшся з': 'By signing in you agree to the', 'політикою конфіденційності': 'privacy policy', 'Автор': 'Author', 'Тема': 'Theme', 'Як у системі': 'System', 'Світла': 'Light', 'Темна': 'Dark', 'Доступна нова версія CarLOG': 'A new version of CarLOG is available', 'Оновити': 'Update', 'Напр. Toyota': 'e.g. Toyota', 'Напр. Corolla': 'e.g. Corolla', 'Напр. 1.6': 'e.g. 1.6', 'Напр. 2015': 'e.g. 2015', 'Держномер': 'Licence plate', '17 символів, є в техпаспорті': '17 characters, on the registration', 'Напр. 120000': 'e.g. 120000', 'Обери дату': 'Pick a date', "Розпізнаю… Якщо інтернет повільний, це може зайняти до хвилини.": "Recognizing… On a slow connection this can take up to a minute.", "Готово! Натисни «Далі», щоб перевірити поля, або додай ще сторінку.": "Done! Tap “Next” to check the fields, or add another page.", "Не вдалося розпізнати — натисни на фото, щоб замінити, або «Ввести вручну».": "Could not recognize it — tap the photo to replace it, or “Enter manually”.", "Не вдалося розпізнати — натисни на фото, щоб спробувати ще раз, або «Ввести вручну».": "Could not recognize it — tap the photo to try again, or “Enter manually”.", "Не вдалося прочитати файл — натисни на нього, щоб замінити, або «Ввести вручну».": "Could not read the file — tap it to replace it, or “Enter manually”.", "Далі": "Next", "Розпізнаю…": "Recognizing…", "Розпізнаю фото… Якщо інтернет повільний, це може зайняти до хвилини.": "Recognizing photos… On a slow connection this can take up to a minute.", "Одне з фото не вдалося розпізнати — натисни на нього, щоб сфотографувати ще раз, або натисни «Далі» й допиши вручну.": "One photo could not be recognized — tap it to retake, or tap “Next” and fill in the rest manually.", "Готово! Натисни «Далі», щоб перевірити поля.": "Done! Tap “Next” to check the fields.", "Додай друге фото або натисни «Далі».": "Add the second photo or tap “Next”.", "Чек: не розпізнано": "Receipt: not recognized", "Одометр: не розпізнано": "Odometer: not recognized", "Чек: помилка, натисни ще раз": "Receipt: error, tap to retry", "Одометр: помилка, натисни ще раз": "Odometer: error, tap to retry", 'Історія версій': 'Version history', 'Не вдалося завантажити історію версій — перевір інтернет.': 'Could not load the version history — check your connection.', 'Сьогодні': 'Today', 'Очистити': 'Clear', 'Про додаток': 'About', 'Облік авто: ТО, пальне, документи й витрати': 'Car log: service, fuel, documents and costs', 'Версія': 'Version', '0.3.5 · альфа': '0.3.5 · alpha', '0.3.6 · альфа': '0.3.6 · alpha', '0.3.7 · бета': '0.3.7 · beta', '0.3.8 · бета': '0.3.8 · beta', '0.3.9 · бета': '0.3.9 · beta', '0.4.0 · бета': '0.4.0 · beta', '0.4.1 · бета': '0.4.1 · beta', '0.4.2 · бета': '0.4.2 · beta', '0.4.3 · бета': '0.4.3 · beta', '0.4.4 · бета': '0.4.4 · beta', '0.4.5 · бета': '0.4.5 · beta', '0.5.0 · бета': '0.5.0 · beta', '0.5.1 · бета': '0.5.1 · beta', "0.6.0 · бета": "0.6.0 · beta", "0.6.1 · бета": "0.6.1 · beta", "0.6.2 · бета": "0.6.2 · beta", "0.7.0 · бета": "0.7.0 · beta", "0.7.1 · бета": "0.7.1 · beta", "0.7.2 · бета": "0.7.2 · beta", "0.8.0 · бета": "0.8.0 · beta", "0.8.1 · бета": "0.8.1 · beta", "0.8.2 · бета": "0.8.2 · beta", "Цей запис уже видалено": "This record has been deleted", "Запис ще не завантажився — немає мережі": "The record hasn't loaded yet — offline", "Сповіщення": "Notifications", "Увімкнено": "On", "Вимкнено": "Off", "Документи": "Documents", "Страховка, техогляд, дорожній податок та інші — за 14, 7 і 1 день до кінця.": "Insurance, MOT, road tax and others — 14, 7 and 1 day before they expire.", "Наступне ТО": "Next service", "Коли до ТО лишиться 1000 км і 500 км.": "When 1,000 km and 500 km are left until the service.", "Пробіг": "Mileage", "Щосуботи — нагадування оновити пробіг, щоб прогноз ТО був точним.": "Every Saturday — a reminder to update the mileage so the service forecast stays accurate.", "Записи родини": "Family records", "Адміну спільного авто — коли учасник додає запис.": "For the admin of a shared car — when a member adds a record.", "Нагадування приходять о 9:00.": "Reminders arrive at 9:00.", "На iPhone сповіщення працюють, коли CarLOG додано на головний екран: «Поділитися» → «На початковий екран», і застосунок відкрито звідти.": "On iPhone, notifications work when CarLOG is added to the Home Screen (Share → Add to Home Screen) and opened from there.", "Цей браузер не підтримує сповіщення.": "This browser doesn't support notifications.", "Сповіщення працюють після входу через Google.": "Notifications work after signing in with Google.", "Сповіщення заборонені в налаштуваннях телефона. Дозволь їх для CarLOG: «Параметри» → «Сповіщення» → CarLOG.": "Notifications are blocked in your phone settings. Allow them for CarLOG: Settings → Notifications → CarLOG.", "Вимкнути": "Turn off", "Увімкнути": "Turn on", "Увімкнено на цьому пристрої.": "On for this device.", "Вмикаю…": "Turning on…", "Сповіщення не дозволено": "Notifications not allowed", "Сповіщення увімкнено": "Notifications on", "Сповіщення вимкнено": "Notifications off", "Спершу потрібно налаштувати сповіщення в базі (SQL з інструкції)": "Notifications need to be set up in the database first", "Не вдалося увімкнути сповіщення": "Couldn't turn on notifications", "Маю код запрошення": "I have an invite code", "Код запрошення": "Invite code", "Введи код, який тобі надіслали, — і авто з усіма записами з'явиться у твоєму CarLOG.": "Enter the code you received and the car with all its records will appear in your CarLOG.", "Приєднатися": "Join", "Приєдную…": "Joining…", "Після цього треба буде увійти через Google.": "You'll then need to sign in with Google.", "Надішли код або посилання тому, кому хочеш дати доступ. Діє один раз, 7 днів.": "Send the code or link to the person you want to give access to. Works once, for 7 days.", "Ввести код: CarLOG → «Різне» → «Маю код запрошення»": "To enter the code: CarLOG → «Misc» → «I have an invite code»", "Скопійовано": "Copied", "Приєднатися можна в застосунку CarLOG": "Joining works in the CarLOG app", "Немає мережі": "Offline", "Доступ": "Access", "Доступ до авто": "Car access", "Поділитися": "Share", "Адмін": "Admin", "Учасник": "Member", "Ти": "You", "Поділись авто з родиною: вони бачитимуть усі записи цього авто й зможуть додавати свої.": "Share the car with your family: they will see all its records and can add their own.", "Учасники бачать усі записи цього авто й додають свої. Редагувати й видаляти можуть лише власні записи.": "Members see all records of this car and add their own. They can edit and delete only their own records.", "Ти учасник: бачиш усі записи цього авто, редагувати й видаляти можеш лише свої.": "You're a member: you see all records of this car and can edit and delete only your own.", "Вийти з авто": "Leave car", "Вийти з авто?": "Leave this car?", "Щоб ділитися авто з родиною, увійди через Google — тоді дані будуть у хмарі.": "To share a car with your family, sign in with Google so your data is in the cloud.", "Поділитися авто": "Share car", "Надішли це посилання тому, кому хочеш дати доступ. Воно одноразове й діє 7 днів.": "Send this link to the person you want to give access to. It works once and is valid for 7 days.", "Копіювати": "Copy", "Надіслати": "Send", "Посилання скопійовано": "Link copied", "Прибрати доступ?": "Remove access?", "Прибрати": "Remove", "Доступ прибрано": "Access removed", "Ти вийшов з авто": "You left the car", "Тебе запросили до авто": "You've been invited to a car", "Увійди через Google — і авто з усіма записами з'явиться у твоєму CarLOG.": "Sign in with Google and the car with all its records will appear in your CarLOG.", "Не зараз": "Not now", "Доступ отримано": "Access granted", "Цей запис додав інший учасник — його можна лише переглядати.": "This record was added by another member — view only.", "Не можна змінити запис іншого учасника": "You can't change another member's record", "Ділитися можна в застосунку CarLOG": "Sharing works in the CarLOG app", "Спершу потрібно оновити базу даних (SQL з інструкції)": "The database needs an update first", "Ділитися може лише адмін авто": "Only the car admin can share", "Запрошення не знайдено": "Invite not found", "Це запрошення вже використали — попроси нове": "This invite was already used — ask for a new one", "Запрошення застаріло — попроси нове": "This invite has expired — ask for a new one", "Не вдалося — перевір інтернет": "Failed — check your connection", "Немає мережі — не вдалося створити запрошення": "Offline — couldn't create an invite", "Закрити": "Close", "Посилання-запрошення": "Invite link", "Прибрати доступ": "Remove access", 'Рекомендації та замітки': 'Recommendations & notes', 'Моя замітка': 'My note', 'Порада СТО': 'Garage advice', 'Новий запис': 'New entry', 'Відкритих записів немає.': 'No open entries.', 'Тут поради з СТО і твої замітки: помітив, що щось скрипить чи працює не так, запиши, щоб не забути сказати на ТО.': 'Garage advice and your own notes: noticed a squeak or something not working right? Note it so you remember to mention it at the service.', 'Мої замітки': 'My notes', '+ Замітка': '+ Note', 'Нова замітка': 'New note', 'Замітка': 'Note', 'Що помітив': 'What you noticed', 'Відкритих заміток немає.': 'No open notes.', 'Опиши, що помітив': 'Describe what you noticed', 'Помітив, що щось скрипить чи працює не так? Запиши тут, щоб не забути сказати на СТО.': 'Noticed a squeak or something not working right? Note it here so you remember to tell the garage.', 'Тут живуть твої авто': 'Your cars live here', 'Додай одне чи кілька авто й перемикайся між ними: у кожного своя історія, пробіг, витрати та документи.': 'Add one or more cars and switch between them: each has its own history, mileage, costs and documents.', 'Гараж': 'Garage', 'Дорога': 'Road', 'Відновити дані': 'Restore data', 'Додати автомобіль': 'Add a car', 'Відновити з бекапу': 'Restore from backup', 'Додавання за 1 хвилину': 'Add in a minute', 'Статистика та графіки': 'Stats & charts', 'Нагадування про документи': 'Document reminders', 'Додати запис': 'Add record', '(необов’язково)': '(optional)', 'Фото можна додати й пізніше — у будь-який момент.': 'You can add a photo later, any time.', 'Інтервал ТО, км': 'Service interval, km', 'Об’єм бака, л': 'Tank capacity, L', 'Вкажи інтервал від 1 000 до 50 000 км': 'Enter an interval from 1,000 to 50,000 km',
  'Витрати': 'Expenses',
  'Весь час': 'All time',
  'Показати ще': 'Show more',
  'Разом за': 'Total for',
  'Місяці': 'Months',
  'Роки': 'Years',
  'Інсталяція': 'Install',
  '+ Прикріпити документ': '+ Attach document',
  'Квитанція': 'Ticket',
  'Квитанції': 'Tickets',
  '+ Прикріпити квитанцію': '+ Attach ticket',
  'Чеки': 'Receipts',
  'Скан': 'Scan',
  'Скани': 'Scans',
  'Разом за рік': 'Year total',
  'Пробіг по місяцях': 'Mileage by month',
  'В середньому на місяць': 'Monthly average',
  'Січ': 'Jan',
  'Лют': 'Feb',
  'Бер': 'Mar',
  'Кві': 'Apr',
  'Тра': 'May',
  'Чер': 'Jun',
  'Лип': 'Jul',
  'Сер': 'Aug',
  'Вер': 'Sep',
  'Жов': 'Oct',
  'Лис': 'Nov',
  'Гру': 'Dec',
  'Додай фото чека, PDF або скрін замовлення — позиції заповняться самі. Друге поле — для другої сторінки чи ще одного чека. Потім перевір і збережи.': 'Add a photo of the receipt, a PDF or a screenshot of the order — items fill in themselves. The second slot is for a second page or another receipt. Then check and save.',
  'Фото, PDF або скрін': 'Photo, PDF or screenshot',
  '+ Прикріпити чек': '+ Attach receipt',
  'Сума позицій': 'Sum of items',
  'Додай хоча б одну позицію': 'Add at least one item',
  'Вкажи ціни позицій або суму': 'Enter item prices or a total',
  'Разом, €': 'Total, €',
  'Запчастини': 'Parts',
  'Що купив': 'What you bought',
  'Де купив': 'Where you bought',
  'Свічки NGK, масляний фільтр Mann…': 'NGK spark plugs, Mann oil filter…',
  'Магазин, сайт…': 'Shop, website…',
  'Запчастини, які купуєш сам. Роботу на СТО записуй у «ТО», щоб витрати не задвоїлися.': 'Parts you buy yourself. Log garage work under “Service” so costs aren’t counted twice.',
  'Додай ключ, щоб заповнювати з фото': 'Add a key to fill in from photos',
  'Безкоштовний ключ Google Gemini — налаштування за хвилину': 'A free Google Gemini key — a one-minute setup',
  'Як це працює': 'How it works',
  'Фотографуєш чек, табло колонки, накладну чи документ — Google Gemini читає дату, суми, літри, пробіг тощо й заповнює поля. Тобі лишається перевірити й зберегти.': 'You snap a receipt, pump display, invoice or document — Google Gemini reads the date, amounts, litres, mileage and so on and fills in the fields. You just check and save.',
  'Навіщо ключ': 'Why a key',
  'CarLOG безкоштовний і не має власного платного ШІ-сервера, тож кожен підключає свій ключ Google. Він безкоштовний, і його ліміту з запасом вистачає для особистого авто.': 'CarLOG is free and has no paid AI server of its own, so everyone connects their own Google key. It is free, and its limit is more than enough for a personal car.',
  'Приватність': 'Privacy',
  'Ключ зберігається лише на цьому пристрої. Фото йдуть напряму в Google, повз будь-які інші сервери. На безкоштовному тарифі Google може використовувати запити для покращення своїх моделей.': 'The key is stored only on this device. Photos go straight to Google, bypassing any other servers. On the free tier Google may use requests to improve its models.',
  'Відкрий': 'Open',
  'і увійди Google-акаунтом': 'and sign in with your Google account',
  'Натисни «Create API key»': 'Click “Create API key”',
  'Скопіюй ключ і встав нижче': 'Copy the key and paste it below',
  'Google AI Studio': 'Google AI Studio',
'Вітаємо в CarLOG': 'Welcome to CarLOG',
  'Твій гараж у кишені: усе про авто в одному місці — на телефоні й комп’ютері.': 'Your garage in your pocket: everything about your car in one place — on your phone and computer.',
  'Сервіс, пальне, догляд і документи': 'Service, fuel, care and documents',
  'Вхід через Google — дані всюди': 'Sign in with Google — data everywhere',
  'Кілька авто в одному акаунті': 'Several cars in one account',
  'Сервіс і ТО': 'Service & maintenance',
  'Журнал заміни мастила, фільтрів і ремонтів з пробігом і цінами.': 'A log of oil, filter changes and repairs with mileage and prices.',
  'Нагадування про наступне ТО': 'Reminders for the next service',
  'Рекомендації майстра, щоб нічого не забути': 'Mechanic’s recommendations, so nothing is forgotten',
  'Фото чеків і накладних до кожного запису': 'Photos of receipts and invoices for every entry',
  'Кожна заправка — за кілька секунд.': 'Log every fill-up in seconds.',
  'Сфотографуй чек чи табло колонки — поля заповняться самі': 'Snap the receipt or pump display — the fields fill in themselves',
  'Середній розхід і вартість кілометра': 'Average consumption and cost per km',
  'Динаміка цін на пальне': 'Fuel price trends',
  'Усе, що тримає авто в формі.': 'Everything that keeps your car in shape.',
  'Мийки з історією та витратами': 'Car washes with history and costs',
  'Шини: сезон, пробіг на них і вік': 'Tyres: season, mileage and age',
  'Розвал-сходження та інші роботи': 'Wheel alignment and other jobs',
  'Документи й витрати': 'Documents & expenses',
  'Терміни, штрафи та статистика — під контролем.': 'Deadlines, fines and statistics — under control.',
  'Страховка й техогляд з нагадуванням про кінець терміну': 'Insurance and MOT with expiry reminders',
  'Штрафи, платні дороги, паркування': 'Fines, toll roads, parking',
  'Витрати й пробіг по роках': 'Costs and mileage by year',
  'Встанови на пристрій': 'Install on your device',
  'Так CarLOG відкриватиметься з іконки, на весь екран — як звичайний застосунок.': 'Then CarLOG opens from its icon, full screen — like a regular app.',
  'Пропустити': 'Skip',
  'Далі': 'Next',
  'Почати': 'Get started',
  'Назад': 'Back',
  'Інший пристрій': 'Other device',
  'Встановити CarLOG': 'Install CarLOG',
  'або вручну:': 'or manually:',
  'Як встановити': 'How to install',
  'Встановлення': 'Install',
  'Знайомство з CarLOG': 'CarLOG intro',
  'CarLOG встановлено': 'CarLOG installed',
  'Встановлений CarLOG відкривається як звичайний застосунок — з іконки, на весь екран і без адресного рядка.': 'Installed CarLOG opens like a regular app — from its icon, full screen, without the address bar.',
  'iPhone · інший браузер': 'iPhone · other browser',
  'iPhone · у месенджері': 'iPhone · in a messenger app',
  'Android · інший браузер': 'Android · other browser',
  'Android · у месенджері': 'Android · in a messenger app',
  'ПК · Chrome / Edge': 'PC · Chrome / Edge',
  'ПК · Firefox': 'PC · Firefox',
  'Натисни «Поділитися» на панелі Safari (в iOS 26 — спершу «⋯»)': 'Tap “Share” in the Safari toolbar (on iOS 26 tap “⋯” first)',
  'Прокрути й обери «На початковий екран»': 'Scroll down and choose “Add to Home Screen”',
  'Натисни «Додати» — CarLOG з’явиться серед застосунків': 'Tap “Add” — CarLOG appears among your apps',
  'Натисни «Поділитися» праворуч в адресному рядку': 'Tap “Share” on the right of the address bar',
  'Обери «Додати на початковий екран»': 'Choose “Add to Home Screen”',
  'Відкрий меню браузера й обери «Поділитися»': 'Open the browser menu and choose “Share”',
  'Обери «На початковий екран»': 'Choose “Add to Home Screen”',
  'Натисни «Додати»': 'Tap “Add”',
  'Це вбудований браузер — відкрий його меню («⋯» або значок компаса)': 'This is an in-app browser — open its menu (“⋯” or the compass icon)',
  'Обери «Відкрити в Safari» або «Відкрити в браузері»': 'Choose “Open in Safari” or “Open in browser”',
  'Натисни меню ⋮ праворуч від адреси': 'Tap the ⋮ menu next to the address',
  'Обери «Встановити застосунок» або «Додати на головний екран»': 'Choose “Install app” or “Add to Home screen”',
  'Підтверди «Встановити»': 'Confirm “Install”',
  'Натисни меню ≡ на нижній панелі': 'Tap the ≡ menu in the bottom bar',
  'Обери «Додати сторінку до» → «Головний екран»': 'Choose “Add page to” → “Home screen”',
  'Підтверди «Додати»': 'Confirm “Add”',
  'Відкрий меню браузера ⋮': 'Open the browser ⋮ menu',
  'Обери «Встановити» або «Додати на головний екран»': 'Choose “Install” or “Add to Home screen”',
  'Підтверди встановлення': 'Confirm the installation',
  'Це вбудований браузер — відкрий його меню ⋮': 'This is an in-app browser — open its ⋮ menu',
  'Обери «Відкрити в Chrome» або «Відкрити в браузері»': 'Choose “Open in Chrome” or “Open in browser”',
  'У Chrome: меню ⋮ → «Встановити застосунок»': 'In Chrome: ⋮ menu → “Install app”',
  'Натисни значок встановлення праворуч в адресному рядку': 'Click the install icon on the right of the address bar',
  'Або в меню браузера знайди «Встановити CarLOG»': 'Or find “Install CarLOG” in the browser menu',
  'Підтверди «Встановити» — відкриватиметься окремим вікном': 'Confirm “Install” — it opens in its own window',
  'Натисни «Поділитися» на панелі Safari (або меню «Файл»)': 'Click “Share” in the Safari toolbar (or the File menu)',
  'Обери «Додати в Dock»': 'Choose “Add to Dock”',
  'Натисни «Додати» — CarLOG з’явиться в Dock': 'Click “Add” — CarLOG appears in the Dock',
  'Firefox на комп’ютері не встановлює вебзастосунки': 'Desktop Firefox can’t install web apps',
  'Відкрий цю сторінку в Chrome, Edge або Safari й встанови звідти': 'Open this page in Chrome, Edge or Safari and install from there',
  'Або просто користуйся у вкладці — все працює так само': 'Or just use it in a tab — everything works the same', 'На iPhone': 'On iPhone', 'У Safari: «Поділитися» → «На початковий екран»': 'In Safari: Share → Add to Home Screen', 'Застосунок': 'App', 'Встановити на пристрій': 'Install on device', '«Поділитися» → «На початковий екран»': 'Share → Add to Home Screen', 'Меню ⋮ → «Додати на головний екран» або «Встановити застосунок»': 'Menu ⋮ → Add to Home screen or Install app', 'Швидко': 'Quick', 'Розробник': 'Developer',
  'Розпізнавання фото': 'Photo recognition', 'Увімкнено': 'On', 'Вимкнено': 'Off', 'Резервна копія': 'Backup', 'Ключ Gemini API': 'Gemini API key', 'Відкрити Google AI Studio': 'Open Google AI Studio', 'Вимкнути': 'Turn off',
  'Чеки, накладні й документи розпізнає Google Gemini. Потрібен власний безкоштовний ключ: відкрий Google AI Studio → «Get API key» → «Create API key», скопіюй і встав сюди. Ключ зберігається лише на цьому пристрої.': 'Receipts, invoices and documents are read by Google Gemini. You need your own free key: open Google AI Studio → Get API key → Create API key, copy it and paste it here. The key is stored only on this device.',
  'Схоже, ключ неповний — скопіюй його ще раз': 'The key looks incomplete — copy it again', 'Розпізнавання вимкнено': 'Recognition turned off', 'Перевіряю…': 'Checking…', 'Google не прийняв цей ключ — перевір, що скопіював його повністю': 'Google rejected this key — check you copied all of it', 'Розпізнавання увімкнено': 'Recognition turned on',
  'Дані зберігаються лише на цьому пристрої. Час від часу зберігай копію — з нею можна перенести все на новий телефон або відновити після очищення браузера. У файлі всі авто, записи, фото й накладні.': 'Data is stored only on this device. Save a backup now and then — it lets you move everything to a new phone or restore after clearing the browser. The file contains all cars, records, photos and invoices.',
  'Зберегти копію': 'Save backup', 'Відновити з файлу': 'Restore from file', 'Відновлення замінить усі поточні дані на дані з файлу.': 'Restoring replaces all current data with the data from the file.', 'Готую файл…': 'Preparing file…', 'Копію збережено': 'Backup saved', 'Не вдалося зберегти копію': 'Could not save the backup', 'Замінити всі поточні дані даними з копії?': 'Replace all current data with the backup?', 'Відновити': 'Restore', 'Це не файл копії CarLOG': 'This is not a CarLOG backup file',
  'Перенести в додаток': 'Move to the app', 'Збереже всі авто, записи, фото й накладні в один файл. У новому додатку CarLOG відкрий ⚙️ → «Резервна копія» → «Відновити з файлу» і вибери цей файл.': 'Saves all cars, records, photos and invoices into one file. In the new CarLOG app open ⚙️ → Backup → Restore from file and pick this file.', 'Зберегти файл': 'Save file', 'Файл готовий': 'File ready', 'Не вдалося зібрати файл': 'Could not build the file',
  'Твій віртуальний гараж': 'Your virtual garage', 'Додай автомобіль, щоб тримати під рукою всі його дані: марку, пробіг, характеристики та документи.': 'Add a car to keep all its details at hand: make, mileage, specs and documents.',
  'Штраф': 'Fine', 'Штрафи': 'Fines', 'Новий штраф': 'New fine', 'За що': 'What for', 'Хто виписав / де': 'Issued by / where', 'Фото штрафу': 'Photo of the fine',
  'Перевищення швидкості, паркування…': 'Speeding, parking…', 'Поліція, камера, Limassol…': 'Police, camera, Limassol…',
  'Тут збиратимуться штрафи — дата, за що й сума. Вони потраплять і в хронологію.': 'Fines will be collected here — date, reason and amount. They also appear in the timeline.',
  'Щоб тут з’явилися документи (страховка, техогляд тощо), додай їх у «Різному».': 'To see documents here (insurance, inspection, etc.), add them under “More”.',
  'Тут з’являтимуться ТО, заправки, мийки, документи й інші витрати.': 'Services, refuels, car washes, documents and other expenses will appear here.',
  'Додай першу заправку — тут з’являться середня витрата, ціна кілометру й запас ходу.': 'Add your first refuel — average consumption, cost per km and range will appear here.',
  'Додай ТО, заправки чи пробіг — тут з’явиться вартість кілометру та витрата пального за рік.': 'Add services, refuels or mileage — the cost per km and fuel consumption for the year will appear here.',
  'Тут з’явиться останній розвал-сходження: дата підтягнеться з накладної ТО або додай вручну.': 'Your latest wheel alignment will appear here: taken from a service invoice, or add it manually.',
  'Записуй мийки — тут буде видно, коли була остання, скільки разів цього року і скільки на це пішло.': 'Log your car washes — you’ll see the last one, how many this year and how much they cost.',
  'Додай шини, які стоять зараз: марку, розмір, сезон і рік з DOT-коду. Тут буде видно пробіг на них і вік.': 'Add the tyres fitted now: brand, size, season and year from the DOT code. Their mileage and age will appear here.',
  'Додай роботи, які робиш на ТО: масло, фільтри, свічки… Для кожної вкажи інтервал у км або місяцях — нагадування прийде за тим, що настане раніше.': 'Add the work you do at each service: oil, filters, spark plugs… Set an interval in km or months for each — you’ll be reminded by whichever comes first.',
  'Додай кілька фото свого авто — вони збережуться тут.': 'Add a few photos of your car — they’ll be kept here.',
  'Знайди якісне зображення свого авто в інтернеті й додай його тут — воно буде на обкладинці. Найкраще підходить фото збоку або спереду на однотонному фоні: тоді картка сама підбере колір під нього.': 'Find a good picture of your car online and add it here — it will be the cover. A side or front photo on a plain background works best: the card will match its colour.',
  'Переставляй фото стрілками. Перше фото — перше в галереї.': 'Reorder photos with the arrows. The first photo comes first in the gallery.',
  'Поки витрата приблизна. Щоб була точною, потрібні хоча б дві заправки з галочкою «до повного бака».': 'Consumption is approximate for now. For an exact figure you need at least two refuels ticked “full tank”.',
  'Витрата рахується між заправками до повного бака: усі літри, залиті після попереднього повного бака, на пройдені кілометри. Для неповних заправок показано лише пробіг.': 'Consumption is calculated between full-tank refuels: all litres added since the previous full tank over the distance driven. Partial refuels show mileage only.',
  'Перед першою заправкою вкажи, скільки літрів уміщує бак — від цього залежать запас ходу й перевірка заправок на помилки.': 'Before your first refuel, enter how many litres the tank holds — range and refuel error checks depend on it.',
  'Разом з усіма даними цього авто: ТО, рекомендаціями, документами, заправками, мийками та іншими витратами. Повернути не вийде.': 'Together with all of this car’s data: services, recommendations, documents, refuels, car washes and other expenses. This can’t be undone.',
  'Дані поки не завантажились. Перевір інтернет — сторінка підхопить їх сама.': 'Data hasn’t loaded yet. Check your connection — the page will pick it up automatically.',
  'Немає доступу до даних цієї сторінки.': 'No access to this page’s data.',
  'У Safari: «Поділитися» → «На початковий екран».': 'In Safari: “Share” → “Add to Home Screen”.',
  'Наприклад, зимові — лежать на зберіганні': 'E.g. winter tyres kept in storage', 'Шини, які стоять на авто': 'Tyres fitted on the car',
  'Встав текст, який я (Claude) дав для інвойсу. Можна кілька записів одразу.': 'Paste the text Claude gave you for the invoice. Several records at once are fine.',
  'Імпорт записів': 'Import records', 'Відновити дані?': 'Restore data?',

  // статистика: пояснення
  'Як рахується статистика': 'How statistics are calculated', 'Як рахується пробіг по роках': 'How mileage by year is calculated',
  'Як рахується вартість кілометру': 'How cost per km is calculated', 'Як рахується витрата пального': 'How fuel consumption is calculated',
  'усі витрати за календарний рік — пальне, ТО й ремонти, шини, документи, мийки та інше — діляться на кілометри, пройдені за цей рік.': 'all expenses for the calendar year — fuel, services and repairs, tyres, documents, car washes and other — are divided by the kilometres driven that year.',
  'літри всіх заправок між першою й останньою «до повного бака» за рік діляться на відстань між ними і множаться на 100. Перша заправка не враховується — це пальне вже було в баку.': 'litres from all refuels between the first and last “full tank” of the year are divided by the distance between them and multiplied by 100. The first refuel isn’t counted — that fuel was already in the tank.',
  '— різниця пробігу на кінець року (або сьогодні) і на 1 січня. Якщо точної відмітки немає, пробіг оцінюється між найближчими записами: ТО, MOT, заправки.': '— the difference between the mileage at the end of the year (or today) and on 1 January. If there is no exact reading, it’s estimated between the nearest records: services, MOT, refuels.',
  'Рахується за календарний рік — з 1 січня по 31 грудня. Для поточного року — з 1 січня до сьогодні.': 'Counted per calendar year — from 1 January to 31 December. For the current year — from 1 January to today.',
  'Пробіг за рік — різниця показників одометра на 1 січня наступного й цього року.': 'Mileage for a year is the difference between odometer readings on 1 January of the next year and of this year.',
  'Якщо на 1 січня немає точного показника, він оцінюється між найближчими записами: ТО, MOT, заправки, ручні оновлення. Такі роки позначені «≈».': 'If there is no exact reading for 1 January, it’s estimated between the nearest records: services, MOT, refuels, manual updates. Such years are marked “≈”.',
  'Чим частіше вноситься пробіг, тим точніші цифри.': 'The more often you log mileage, the more accurate the figures.',
  'ТО й ремонт': 'Service and repairs', 'Мийки та інше': 'Car washes and other', 'Відрізок': 'Period', 'Залито за цей час': 'Added in this period',
  'без першої заправки': 'excluding the first refuel', 'Витрата': 'Consumption', 'Документи ': 'Documents',
};

/* ---------- фрази з числами, датами, назвами ---------- */
const D8 = '(\\d{2}\\.\\d{2}\\.\\d{4})';
const T = s => tr(s) ?? s;                    // перекласти шматок, якщо можна
const q = s => '“' + T(s) + '”';
const plural = (n, one, many) => (+String(n).replace(/[^\d.-]/g, '') === 1 ? one : many);
const P = [
  [/^Відправляю зміни \((\d+)\)…$/, (m, n) => `Sending changes (${n})…`],
  [/^Готую файли (\d+)\/(\d+)…$/, (m, a, b) => `Preparing files ${a}/${b}…`],
  [/^Відновлено \(файлів: (\d+)\)$/, (m, n) => `Restored (files: ${n})`],
  [/^Плата за дорогу (\d\d\.\d\d\.\d{4})$/, (m, d) => `Road toll ${d}`],
  [/^Паркінг (\d\d\.\d\d\.\d{4})$/, (m, d) => `Parking ${d}`],
  [/^Штраф (\d\d\.\d\d\.\d{4})$/, (m, d) => `Fine ${d}`],
  [/^Проїхано (.+) км$/, (m, n) => `Driven ${n} km`],
  [/^з (\d\d\.\d\d)$/, (m, d) => `from ${d}`],
  [/^Показати всі \((\d+)\)$/, (m, n) => `Show all (${n})`],
  [/^Показати історію \((\d+)\)$/, (m, n) => `Show history (${n})`],
  [/^Показати виконані \((\d+)\)$/, (m, n) => `Show completed (${n})`],
  [/^ще ([\d\s ,]+) дн\.$/, (m, n) => `${n} ${plural(n, 'day', 'days')} left`],
  [/^ще (.+ km)$/, (m, k) => `${k} left`],
  [/^([\d\s ,]+) дн\. тому$/, (m, n) => `${n} ${plural(n, 'day', 'days')} ago`],
  [/^архів · ([\d\s ,]+) дн\. тому$/, (m, n) => `archive · ${n} ${plural(n, 'day', 'days')} ago`],
  [/^прострочено ([\d\s ,]+) дн\.$/, (m, n) => `overdue by ${n} ${plural(n, 'day', 'days')}`],
  [/^прострочено на (.+)$/i, (m, x) => `overdue by ${units(x)}`],
  [/^перепробіг (.+)$/, (m, x) => `over by ${units(x)}`],
  [/^([\d\s ,]+) міс тому$/, (m, n) => `${n} mo ago`],
  [/^([\d.,]+) р\. тому$/, (m, n) => `${n} yr ago`],
  [/^([\d]+) р\.(?: ([\d]+) міс)?$/, (m, y, mo) => `${y} yr${mo ? ' ' + mo + ' mo' : ''}`],
  [/^([\d]+) міс$/, (m, n) => `${n} mo`],
  [/^([\d\s ,]+) дн\.$/, (m, n) => `${n} ${plural(n, 'day', 'days')}`],
  [new RegExp('^до ' + D8 + '$'), (m, d) => `until ${d}`],
  [new RegExp('^діяв до ' + D8 + '$'), (m, d) => `expired ${d}`],
  [new RegExp('^Пробіг станом на ' + D8 + '$'), (m, d) => `Mileage as of ${d}`],
  [/^Пробіг (.+ km)$/, (m, k) => `Mileage ${k}`],
  [/^Інтервал ТО: (.+)$/, (m, k) => `Service interval: ${units(k)}`],
  [/^(.+ km) \/ ([\d]+) mo$/, (m, k, mo) => `${k} / ${mo} mo`],
  [new RegExp('^на (.+ km) або до ' + D8 + '$'), (m, k, d) => `at ${k} or by ${d}`],
  [/^на (.+ km)$/, (m, k) => `at ${k}`],
  [new RegExp('^до ' + D8 + ' або на (.+ km)$'), (m, d, k) => `by ${d} or at ${k}`],
  [/^Залишилось (.+)$/, (m, k) => `${k} left`],
  [/^Уже на (.+ km) більше$/, (m, k) => `${k} over`],
  [/^зроблено на (.+ km)$/, (m, k) => `done at ${k}`],
  [/^(.+ km) після розвалу$/, (m, k) => `${k} since alignment`],
  [new RegExp('^Видалити запис ТО від ' + D8 + '\\?$'), (m, d) => `Delete the service record from ${d}?`],
  [new RegExp('^Видалити розвал-сходження від ' + D8 + '\\?$'), (m, d) => `Delete the wheel alignment from ${d}?`],
  [new RegExp('^Видалити мийку від ' + D8 + '\\?$'), (m, d) => `Delete the car wash from ${d}?`],
  [new RegExp('^Видалити «(.+)» до ' + D8 + '\\?$'), (m, x, d) => `Delete ${q(x)} valid until ${d}?`],
  [/^Видалити шини «(.*)»\?$/, (m, x) => `Delete tyres ${q(x)}?`],
  [/^Видалити «(.+)»\?$/, (m, x) => `Delete ${q(x)}?`],
  [/^Видалити (.+)\?$/, (m, x) => `Delete ${T(x)}?`],
  [/^Оновити термін: (.+)$/, (m, x) => `Renew: ${T(x)}`],
  [/^Виправити останній запис \((.+)\)$/, (m, k) => `Correct the last entry (${units(k)})`],
  [new RegExp('^(Мийка|Заправка|Витрата|Розвал-сходження) ' + D8 + '$'), (m, w, d) => `${T(w === 'Мийка' ? 'Car wash' : w)} ${d}`],
  [new RegExp('^Мийка · ' + D8 + '$'), (m, d) => `Car wash · ${d}`],
  [/^Мийка · (.+)$/, (m, x) => `Car wash · ${T(x.charAt(0).toUpperCase() + x.slice(1)).toLowerCase()}`],
  [/^За (\d{4}) рік$/, (m, y) => `In ${y}`],
  [/^Статистика за (\d{4}) рік$/, (m, y) => `Statistics for ${y}`],
  [/^Статистика за останні (\d+) міс$/, (m, n) => `Statistics for the last ${n} months`],
  [/^(\d+) (мийка|мийки|мийок)$/, (m, n) => `${n} ${plural(n, 'wash', 'washes')}`],
  [/^Додано: (\d+)$/, (m, n) => `Added: ${n}`],
  [/^Додано фото: (\d+)$/, (m, n) => `Photos added: ${n}`],
  [/^Додати (\d+)$/, (m, n) => `Add ${n}`],
  [/^Завантажую (\d+) з (\d+)…$/, (m, a, b) => `Uploading ${a} of ${b}…`],
  [/^Має бути більше ніж (.+)$/, (m, k) => `Must be more than ${units(k)}`],
  [/^Менше за останній відомий \((.+)\)$/, (m, k) => `Less than the last known (${units(k)})`],
  [/^Не менше за попередній \((.+)\)$/, (m, k) => `Not less than the previous (${units(k)})`],
  [/^Увага: пробіг менший за останній відомий \((.+)\)\.$/, (m, k) => `Note: the mileage is lower than the last known (${units(k)}).`],
  [/^Бак уміщує (.+) л$/, (m, n) => `The tank holds ${n} L`],
  [/^Нічого не знайдено за «(.+)»\.$/, (m, x) => `Nothing found for “${x}”.`],
  [/^Запис (.*)$/, (m, x) => `Record ${x}`],
  [/^Ціна за л, (.+)$/, (m, c) => `Price per L, ${c}`],
  [/^Сума, (.+)$/, (m, c) => `Amount, ${c}`],
  [/^Вартість, (.+)$/, (m, c) => `Cost, ${c}`],
  [/^Шиномонтаж, (.+)$/, (m, c) => `Tyre fitting, ${c}`],
  [/^Вартість комплекту, (.+)$/, (m, c) => `Set price, ${c}`],
  [/^замінити (.+)$/, (m, x) => `replace ${EN[x] ?? x.split(/, | та /).map(T).join(', ').replace(/, ([^,]+)$/, ' and $1')}`],
  [/^Пора на (зимові|літні) шини$/, (m, s) => `Time for ${s === 'зимові' ? 'winter' : 'summer'} tyres`],
  [/^Зараз стоять (.+)\. На зберіганні: (.+)$/, (m, a, b) => `Currently fitted: ${T(a)}. In storage: ${T(b)}`],
  [/^(.+?) підуть в історію шин\.$/, (m, x) => `${x} will move to the tyre history.`],
  [/^(.+?) підуть в історію$/, (m, x) => `${T(x)} will move to the history`],
  [/^Ставимо (.+?), (.+?) — на зберігання\. Вартість шиномонтажу піде у витрати й хронологію\.$/, (m, a, b) => `Fitting ${T(a)}, ${T(b)} go into storage. The fitting cost goes to expenses and the timeline.`],
  [/^Ставимо (.+?)\. Вартість шиномонтажу піде у витрати й хронологію\.$/, (m, a) => `Fitting ${T(a)}. The fitting cost goes to expenses and the timeline.`],
  [/^Взято з «(.+)»\. Видалення лише сховає його тут — сам запис ТО лишиться\.$/, (m, x) => `Taken from “${T(x)}”. Deleting only hides it here — the service record itself stays.`],
  [/^Записи з копії буде додано \(однакові — перезаписано\): (\d+) авто, (\d+) записів\.$/, (m, a, b) => `Records from the backup will be added (matching ones overwritten): ${a} ${plural(a, 'car', 'cars')}, ${b} records.`],
  [/^(\d+) позицій$/, (m, n) => `${n} items`],
  [/^Накладна (.+)$/, (m, x) => `Invoice ${x}`],
  [/^Накладна (.+) \(PDF\)$/, (m, x) => `Invoice ${x} (PDF)`],
  [/^Сертифікат (.+)$/, (m, x) => `Certificate ${x}`],
  [/^([\d.,]+) (бензин|дизель|гібрид|електро|газ \(lpg\))$/i, (m, v, f) => `${v} ${T(f.toLowerCase())}`],
  [/^з ТО$/, () => 'from service'],
  [new RegExp('^знято ' + D8 + '$'), (m, d) => `removed ${d}`],
  [/^Не вдалося: (.+)$/, (m, x) => `Failed: ${x}`],
  [/^Нові шини \(на зберігання\)$/, () => 'New tyres (for storage)'],
  [/^через (.+)$/, (m, x) => `in ${units(x)}`],
  [/^за (.+) км$/, (m, n) => `over ${n} km`],
  [/^· (.+)$/, (m, x) => '· ' + T(x)],
  [/^вже є, пропущу$/, () => 'already exists, skipped'],
];

/* ---------- одиниці в рядках з числами ---------- */
const NL = '(?<![А-ЯҐЄІЇа-яґєіїA-Za-z])', NR = '(?![А-ЯҐЄІЇа-яґєіїA-Za-z])';
const U = [
  [new RegExp(NL + 'л/100 км' + NR, 'g'), 'L/100 km'],
  [new RegExp(NL + 'км' + NR, 'g'), 'km'],
  [/(\d)\s?дн\.(?!\S)/g, '$1 d'],
  [new RegExp('(\\d) міс' + NR, 'g'), '$1 mo'],
  [/(\d) р\.(?!\S)/g, '$1 yr'],
  [new RegExp('(\\d)\\s?л' + NR, 'g'), '$1 L'],
  [new RegExp('/л' + NR, 'g'), '/L'],
  [new RegExp('/км' + NR, 'g'), '/km'],
  [new RegExp(NL + 'шт' + NR, 'g'), 'pcs'],
];
function units(s) { let o = s; for (const [re, r] of U) o = o.replace(re, r); return o; }

const CY = /[А-ЯҐЄІЇа-яґєії]/;
const missed = new Set();
function tr(core) {
  if (!CY.test(core)) return null;
  if (EN[core] != null) return EN[core];
  const dot = core.includes(' · ');
  /* фрази з « · » ділимо на частини, крім шаблонів, де « · » — частина фрази */
  const pats = dot ? P.filter(([re]) => re.source.includes('·')) : P;
  for (const [re, f] of pats) { const m = core.match(re); if (m) return f(...m); }
  const u = units(core);
  if (!CY.test(u)) return u;
  if (EN[u] != null) return EN[u];
  for (const [re, f] of pats) { const m = u.match(re); if (m) return f(...m); }
  if (dot) { const parts = core.split(' · ').map(p => tr(p) ?? units(p)); return parts.join(' · '); }
  missed.add(core); return null;
}
window.__i18nMissed = missed;
window.tr = s => tr(String(s)) ?? s;

/* «Різне» у навігації — розділ «More», в інших місцях — категорія «Other» */
const NAV = { 'Різне': 'More' };
function trNode(n) {
  const v = n.nodeValue; if (!v || !CY.test(v)) return;
  const p = n.parentElement, key = v.trim();
  if (p && NAV[key] && p.closest('.tabs, #title')) { n.nodeValue = v.replace(key, NAV[key]); return; }
  const lead = v.match(/^\s*/)[0], trail = v.match(/\s*$/)[0];
  const core = v.slice(lead.length, v.length - trail.length).replace(/\s+/g, ' ');
  const t = tr(core); if (t != null && t !== core) n.nodeValue = lead + t + trail;
}
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
function trEl(el) {
  for (const a of ATTRS) { const v = el.getAttribute && el.getAttribute(a); if (v && CY.test(v)) { const t = tr(v.replace(/\s+/g, ' ').trim()); if (t != null) el.setAttribute(a, t); } }
}
function trTree(root) {
  if (root.nodeType === 3) return trNode(root);
  if (root.nodeType !== 1) return;
  if (root.closest && root.closest('script,style')) return;
  trEl(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n; while ((n = w.nextNode())) { if (n.nodeType === 3) { const p = n.parentElement; if (p && /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.tagName)) continue; trNode(n); } else trEl(n); }
}
const mo = new MutationObserver(list => {
  for (const m of list) {
    if (m.type === 'characterData') trNode(m.target);
    else if (m.type === 'attributes') trEl(m.target);
    else m.addedNodes.forEach(trTree);
  }
});
function start() {
  trTree(document.body);
  if (CY.test(document.title)) document.title = tr(document.title) ?? document.title;
  mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
