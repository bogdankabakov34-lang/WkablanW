#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN

#include <windows.h>
#include <shlobj.h>
#include <stdio.h>
#include <wchar.h>

static void print_w(const wchar_t *s) {
    HANDLE hOut = GetStdHandle(STD_OUTPUT_HANDLE);
    DWORD written = 0;
    WriteConsoleW(hOut, s, (DWORD)wcslen(s), &written, NULL);
}

static void read_line_w(wchar_t *buf, size_t maxChars) {
    HANDLE hIn = GetStdHandle(STD_INPUT_HANDLE);
    DWORD read = 0;
    buf[0] = L'\0';
    if (ReadConsoleW(hIn, buf, (DWORD)(maxChars - 1), &read, NULL)) {
        buf[read] = L'\0';
        while (read > 0 && (buf[read - 1] == L'\r' || buf[read - 1] == L'\n' || buf[read - 1] == L' ')) {
            buf[--read] = L'\0';
        }
    }
}

static BOOL file_exists_w(const wchar_t *path) {
    DWORD attr = GetFileAttributesW(path);
    return (attr != INVALID_FILE_ATTRIBUTES) && !(attr & FILE_ATTRIBUTE_DIRECTORY);
}

static BOOL dir_exists_w(const wchar_t *path) {
    DWORD attr = GetFileAttributesW(path);
    return (attr != INVALID_FILE_ATTRIBUTES) && (attr & FILE_ATTRIBUTE_DIRECTORY);
}

static int detect_loader_in_versions(const wchar_t *mcDir) {
    wchar_t pattern[MAX_PATH];
    _snwprintf(pattern, MAX_PATH, L"%ls\\versions\\*1.21.11*", mcDir);
    WIN32_FIND_DATAW fd;
    HANDLE h = FindFirstFileW(pattern, &fd);
    BOOL hasForge = FALSE;
    BOOL hasNeo = FALSE;
    if (h != INVALID_HANDLE_VALUE) {
        do {
            wchar_t lower[MAX_PATH];
            wcsncpy(lower, fd.cFileName, MAX_PATH - 1);
            lower[MAX_PATH - 1] = L'\0';
            _wcslwr(lower);
            if (wcsstr(lower, L"neoforge")) hasNeo = TRUE;
            else if (wcsstr(lower, L"forge")) hasForge = TRUE;
        } while (FindNextFileW(h, &fd));
        FindClose(h);
    }
    if (hasForge && !hasNeo) return 1;
    if (hasNeo && !hasForge) return 2;
    return 0;
}

static void remove_old_vortex_jars(const wchar_t *modsDir) {
    wchar_t pattern[MAX_PATH];
    _snwprintf(pattern, MAX_PATH, L"%ls\\vortexpve-*.jar", modsDir);
    WIN32_FIND_DATAW fd;
    HANDLE h = FindFirstFileW(pattern, &fd);
    if (h != INVALID_HANDLE_VALUE) {
        do {
            wchar_t full[MAX_PATH];
            _snwprintf(full, MAX_PATH, L"%ls\\%ls", modsDir, fd.cFileName);
            DeleteFileW(full);
        } while (FindNextFileW(h, &fd));
        FindClose(h);
    }
}

int wmain(void) {
    SetConsoleOutputCP(CP_UTF8);
    SetConsoleCP(CP_UTF8);
    SetConsoleTitleW(L"VortexPvE 1.21.11 — Установщик мода в Minecraft");

    print_w(L"\n=========================================================\n");
    print_w(L"   VortexPvE v1.0.0 — Установщик мода для Minecraft 1.21.11\n");
    print_w(L"   Внутриигровое ClickGUI-меню (Right Shift) · 21 PvE модуль\n");
    print_w(L"=========================================================\n\n");

    wchar_t exePath[MAX_PATH];
    GetModuleFileNameW(NULL, exePath, MAX_PATH);
    wchar_t *lastSlash = wcsrchr(exePath, L'\\');
    if (lastSlash) *lastSlash = L'\0';

    wchar_t forgeJar[MAX_PATH], neoJar[MAX_PATH];
    _snwprintf(forgeJar, MAX_PATH, L"%ls\\vortexpve-forge-1.21.11.jar", exePath);
    _snwprintf(neoJar, MAX_PATH, L"%ls\\vortexpve-neoforge-1.21.11.jar", exePath);

    if (!file_exists_w(forgeJar) && !file_exists_w(neoJar)) {
        print_w(L"[ОШИБКА] Рядом с установщиком не найдены .jar файлы мода!\n");
        print_w(L"Положите vortexpve-forge-1.21.11.jar и/или vortexpve-neoforge-1.21.11.jar\n");
        print_w(L"в одну папку с VortexPvE-Installer.exe.\n\n");
        print_w(L"Нажмите Enter для выхода...");
        wchar_t tmp[16];
        read_line_w(tmp, 16);
        return 1;
    }

    // Locate default %APPDATA%\.minecraft
    wchar_t appData[MAX_PATH] = {0};
    wchar_t mcDir[MAX_PATH] = {0};
    wchar_t modsDir[MAX_PATH] = {0};
    if (SUCCEEDED(SHGetFolderPathW(NULL, CSIDL_APPDATA, NULL, 0, appData))) {
        _snwprintf(mcDir, MAX_PATH, L"%ls\\.minecraft", appData);
        _snwprintf(modsDir, MAX_PATH, L"%ls\\mods", mcDir);
    }

    int detected = mcDir[0] ? detect_loader_in_versions(mcDir) : 0;

    print_w(L"Выберите загрузчик модов Minecraft 1.21.11:\n");
    print_w(detected == 1
        ? L"  [1] Forge 1.21.11 (61.x)    <-- найден в .minecraft\\versions!\n"
        : L"  [1] Forge 1.21.11 (61.x)\n");
    print_w(detected == 2
        ? L"  [2] NeoForge 1.21.11 (21.11) <-- найден в .minecraft\\versions!\n"
        : L"  [2] NeoForge 1.21.11 (21.11)\n");
    print_w(L"\nВведите 1 или 2 (Enter = ");
    print_w(detected == 2 ? L"NeoForge" : L"Forge");
    print_w(L"): ");

    wchar_t choice[32];
    read_line_w(choice, 32);
    int loader = (detected == 2) ? 2 : 1;
    if (choice[0] == L'1') loader = 1;
    else if (choice[0] == L'2') loader = 2;

    const wchar_t *srcJar = (loader == 2) ? neoJar : forgeJar;
    const wchar_t *jarName = (loader == 2) ? L"vortexpve-neoforge-1.21.11.jar" : L"vortexpve-forge-1.21.11.jar";

    if (!file_exists_w(srcJar)) {
        print_w(L"\n[ОШИБКА] Файл мода не найден: ");
        print_w(jarName);
        print_w(L"\nНажмите Enter для выхода...");
        read_line_w(choice, 32);
        return 1;
    }

    print_w(L"\nПапка mods по умолчанию:\n  ");
    print_w(modsDir[0] ? modsDir : L"(не найдена)");
    print_w(L"\nНажмите Enter для установки туда, или вставьте свой путь к папке mods:\n> ");

    wchar_t customDir[MAX_PATH];
    read_line_w(customDir, MAX_PATH);
    if (customDir[0] != L'\0') {
        // Strip surrounding quotes if pasted from Explorer
        size_t len = wcslen(customDir);
        if (len >= 2 && customDir[0] == L'"' && customDir[len - 1] == L'"') {
            customDir[len - 1] = L'\0';
            wmemmove(customDir, customDir + 1, len - 1);
        }
        wcsncpy(modsDir, customDir, MAX_PATH - 1);
        modsDir[MAX_PATH - 1] = L'\0';
    }

    if (!dir_exists_w(modsDir)) {
        CreateDirectoryW(modsDir, NULL);
    }
    if (!dir_exists_w(modsDir)) {
        print_w(L"\n[ОШИБКА] Не удалось открыть или создать папку: ");
        print_w(modsDir);
        print_w(L"\nНажмите Enter для выхода...");
        read_line_w(choice, 32);
        return 1;
    }

    remove_old_vortex_jars(modsDir);

    wchar_t dstJar[MAX_PATH];
    _snwprintf(dstJar, MAX_PATH, L"%ls\\%ls", modsDir, jarName);

    if (!CopyFileW(srcJar, dstJar, FALSE)) {
        print_w(L"\n[ОШИБКА] Не удалось скопировать файл (возможно, Minecraft сейчас открыт?).\n");
        print_w(L"Закройте Minecraft и запустите установщик снова.\n\nНажмите Enter...");
        read_line_w(choice, 32);
        return 1;
    }

    print_w(L"\n=========================================================\n");
    print_w(L"  ГОТОВО! Мод успешно установлен в:\n  ");
    print_w(dstJar);
    print_w(L"\n\n  Как пользоваться:\n");
    print_w(L"   1. Запустите Minecraft 1.21.11 (");
    print_w(loader == 2 ? L"NeoForge" : L"Forge");
    print_w(L") и зайдите на свой сервер.\n");
    print_w(L"   2. Нажмите [Right Shift] прямо в игре — откроется меню VortexPvE!\n");
    print_w(L"   3. ЛКМ по функции = Вкл/Выкл, ПКМ = Настройки и ползунки.\n");
    print_w(L"=========================================================\n\n");
    print_w(L"Нажмите Enter для выхода...");
    read_line_w(choice, 32);
    return 0;
}
