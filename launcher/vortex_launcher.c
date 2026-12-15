#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN

#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shellapi.h>
#include <conio.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdbool.h>

static HANDLE g_childProcess = NULL;
static HANDLE g_jobObject = NULL;
static volatile bool g_shouldExit = false;

static void enable_console_utf8_and_ansi(void) {
    SetConsoleOutputCP(CP_UTF8);
    SetConsoleCP(CP_UTF8);
    SetConsoleTitleW(L"VortexPvE v2.0 — Minecraft PvE Automation Client");

    HANDLE hOut = GetStdHandle(STD_OUTPUT_HANDLE);
    if (hOut != INVALID_HANDLE_VALUE) {
        DWORD mode = 0;
        if (GetConsoleMode(hOut, &mode)) {
            SetConsoleMode(hOut, mode | ENABLE_VIRTUAL_TERMINAL_PROCESSING);
        }
    }
}

static void print_banner(void) {
    printf("\n");
    printf("\x1b[36m  ╔══════════════════════════════════════════════════════════════╗\x1b[0m\n");
    printf("\x1b[36m  ║\x1b[0m  \x1b[1;96m⚡ VORTEX PvE v2.0\x1b[0m  \x1b[95m— Minecraft PvE Automation Suite\x1b[0m      \x1b[36m║\x1b[0m\n");
    printf("\x1b[36m  ║\x1b[0m  \x1b[90mВерсии: MC 1.12.2 – 1.21.11 / 26.1  |  24 модуля + HUD\x1b[0m    \x1b[36m║\x1b[0m\n");
    printf("\x1b[36m  ╚══════════════════════════════════════════════════════════════╝\x1b[0m\n\n");
}

static bool file_exists_w(const wchar_t *path) {
    DWORD attr = GetFileAttributesW(path);
    return (attr != INVALID_FILE_ATTRIBUTES) && !(attr & FILE_ATTRIBUTE_DIRECTORY);
}

static bool dir_exists_w(const wchar_t *path) {
    DWORD attr = GetFileAttributesW(path);
    return (attr != INVALID_FILE_ATTRIBUTES) && (attr & FILE_ATTRIBUTE_DIRECTORY);
}

static bool resolve_project_root(wchar_t *outDir, DWORD outLen) {
    wchar_t exePath[MAX_PATH * 2];
    DWORD len = GetModuleFileNameW(NULL, exePath, MAX_PATH * 2);
    if (len == 0) return false;

    wchar_t *lastSlash = wcsrchr(exePath, L'\\');
    if (lastSlash) *lastSlash = L'\0';

    wchar_t checkServer[MAX_PATH * 2];
    _snwprintf(checkServer, MAX_PATH * 2, L"%s\\src\\server.js", exePath);
    if (file_exists_w(checkServer)) {
        wcsncpy(outDir, exePath, outLen - 1);
        outDir[outLen - 1] = L'\0';
        return true;
    }

    // Если exe находится внутри папки launcher/ — пробуем на уровень выше
    lastSlash = wcsrchr(exePath, L'\\');
    if (lastSlash) {
        *lastSlash = L'\0';
        _snwprintf(checkServer, MAX_PATH * 2, L"%s\\src\\server.js", exePath);
        if (file_exists_w(checkServer)) {
            wcsncpy(outDir, exePath, outLen - 1);
            outDir[outLen - 1] = L'\0';
            return true;
        }
    }
    return false;
}

static bool find_node_exe(wchar_t *outPath, DWORD outLen) {
    if (SearchPathW(NULL, L"node.exe", NULL, outLen, outPath, NULL) > 0) {
        return true;
    }

    const wchar_t *candidates[] = {
        L"C:\\Program Files\\nodejs\\node.exe",
        L"C:\\Program Files (x86)\\nodejs\\node.exe"
    };
    for (int i = 0; i < 2; i++) {
        if (file_exists_w(candidates[i])) {
            wcsncpy(outPath, candidates[i], outLen - 1);
            outPath[outLen - 1] = L'\0';
            return true;
        }
    }

    wchar_t localApp[MAX_PATH];
    if (GetEnvironmentVariableW(L"LOCALAPPDATA", localApp, MAX_PATH) > 0) {
        wchar_t alt[MAX_PATH * 2];
        _snwprintf(alt, MAX_PATH * 2, L"%s\\Programs\\nodejs\\node.exe", localApp);
        if (file_exists_w(alt)) {
            wcsncpy(outPath, alt, outLen - 1);
            outPath[outLen - 1] = L'\0';
            return true;
        }
    }
    return false;
}

static bool tcp_port_open(int port) {
    SOCKET s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (s == INVALID_SOCKET) return false;

    DWORD timeout = 250;
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, (const char *)&timeout, sizeof(timeout));
    setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, (const char *)&timeout, sizeof(timeout));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_port = htons((unsigned short)port);
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);

    bool open = (connect(s, (struct sockaddr *)&addr, sizeof(addr)) == 0);
    closesocket(s);
    return open;
}

static bool is_vortex_running_on(int port) {
    SOCKET s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (s == INVALID_SOCKET) return false;

    DWORD timeout = 600;
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, (const char *)&timeout, sizeof(timeout));
    setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, (const char *)&timeout, sizeof(timeout));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_port = htons((unsigned short)port);
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);

    if (connect(s, (struct sockaddr *)&addr, sizeof(addr)) != 0) {
        closesocket(s);
        return false;
    }

    const char *req = "GET /api/meta HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n";
    send(s, req, (int)strlen(req), 0);

    char buf[1024];
    int n = recv(s, buf, sizeof(buf) - 1, 0);
    closesocket(s);
    if (n <= 0) return false;
    buf[n] = '\0';
    return strstr(buf, "VortexPvE") != NULL;
}

static bool open_as_desktop_app(const wchar_t *url) {
    const wchar_t *browsers[] = {
        L"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        L"C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
        L"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        L"C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
    };

    wchar_t localApp[MAX_PATH];
    wchar_t localChrome[MAX_PATH * 2] = L"";
    if (GetEnvironmentVariableW(L"LOCALAPPDATA", localApp, MAX_PATH) > 0) {
        _snwprintf(localChrome, MAX_PATH * 2, L"%s\\Google\\Chrome\\Application\\chrome.exe", localApp);
    }

    const wchar_t *chosen = NULL;
    for (int i = 0; i < 4; i++) {
        if (file_exists_w(browsers[i])) {
            chosen = browsers[i];
            break;
        }
    }
    if (!chosen && localChrome[0] && file_exists_w(localChrome)) {
        chosen = localChrome;
    }
    if (!chosen) return false;

    wchar_t args[1024];
    _snwprintf(args, 1024, L"--app=%s --window-size=1460,920", url);
    HINSTANCE res = ShellExecuteW(NULL, L"open", chosen, args, NULL, SW_SHOWNORMAL);
    return ((INT_PTR)res > 32);
}

static void open_in_browser(const wchar_t *url) {
    ShellExecuteW(NULL, L"open", url, NULL, NULL, SW_SHOWNORMAL);
}

static void stop_child_server(void) {
    if (g_jobObject) {
        CloseHandle(g_jobObject);
        g_jobObject = NULL;
    }
    if (g_childProcess) {
        TerminateProcess(g_childProcess, 0);
        CloseHandle(g_childProcess);
        g_childProcess = NULL;
    }
}

static BOOL WINAPI console_ctrl_handler(DWORD ctrlType) {
    switch (ctrlType) {
        case CTRL_C_EVENT:
        case CTRL_CLOSE_EVENT:
        case CTRL_BREAK_EVENT:
        case CTRL_SHUTDOWN_EVENT:
            g_shouldExit = true;
            stop_child_server();
            return TRUE;
        default:
            return FALSE;
    }
}

static bool run_npm_install(const wchar_t *projectRoot) {
    printf("\x1b[33m[*] Первый запуск: устанавливаю пакеты Minecraft (mineflayer, pathfinder, express, ws)...\x1b[0m\n");
    printf("\x1b[90m    Это произойдёт только один раз и займёт ~20–40 секунд.\x1b[0m\n\n");

    wchar_t cmdLine[] = L"cmd.exe /c npm install";
    STARTUPINFOW si;
    PROCESS_INFORMATION pi;
    memset(&si, 0, sizeof(si));
    memset(&pi, 0, sizeof(pi));
    si.cb = sizeof(si);

    if (!CreateProcessW(NULL, cmdLine, NULL, NULL, FALSE, 0, NULL, projectRoot, &si, &pi)) {
        return false;
    }
    WaitForSingleObject(pi.hProcess, INFINITE);
    DWORD exitCode = 1;
    GetExitCodeProcess(pi.hProcess, &exitCode);
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    return exitCode == 0;
}

int wmain(int argc, wchar_t *argv[]) {
    (void)argc;
    (void)argv;

    enable_console_utf8_and_ansi();
    SetConsoleCtrlHandler(console_ctrl_handler, TRUE);
    print_banner();

    WSADATA wsa;
    WSAStartup(MAKEWORD(2, 2), &wsa);

    wchar_t projectRoot[MAX_PATH * 2];
    if (!resolve_project_root(projectRoot, MAX_PATH * 2)) {
        MessageBoxW(
            NULL,
            L"Не найден файл src\\server.js!\n\nЗапускайте VortexPvE.exe прямо из корневой папки проекта рядом с package.json и папкой src.",
            L"VortexPvE — Ошибка запуска",
            MB_OK | MB_ICONERROR
        );
        WSACleanup();
        return 1;
    }
    SetCurrentDirectoryW(projectRoot);

    // Проверка, не запущен ли VortexPvE уже на порту 3000
    if (is_vortex_running_on(3000)) {
        printf("\x1b[32m[✔] VortexPvE уже запущен на http://localhost:3000 — открываю окно клиента!\x1b[0m\n");
        if (!open_as_desktop_app(L"http://localhost:3000")) {
            open_in_browser(L"http://localhost:3000");
        }
        WSACleanup();
        return 0;
    }

    // Поиск Node.js
    wchar_t nodePath[MAX_PATH * 2];
    if (!find_node_exe(nodePath, MAX_PATH * 2)) {
        printf("\x1b[31m[✘] Node.js не найден на этом компьютере!\x1b[0m\n");
        int choice = MessageBoxW(
            NULL,
            L"Для работы VortexPvE требуется Node.js (версия 18 или выше).\n\nОткрыть официальную страницу загрузки nodejs.org?",
            L"VortexPvE — Требуется Node.js",
            MB_YESNO | MB_ICONWARNING
        );
        if (choice == IDYES) {
            open_in_browser(L"https://nodejs.org/ru/download");
        }
        WSACleanup();
        return 1;
    }

    // Авто-установка зависимостей при первом запуске
    wchar_t mfCheck[MAX_PATH * 2];
    _snwprintf(mfCheck, MAX_PATH * 2, L"%s\\node_modules\\mineflayer", projectRoot);
    if (!dir_exists_w(mfCheck)) {
        if (!run_npm_install(projectRoot)) {
            MessageBoxW(
                NULL,
                L"Не удалось автоматически установить зависимости (npm install).\nПроверьте подключение к интернету и попробуйте снова.",
                L"VortexPvE — Ошибка npm install",
                MB_OK | MB_ICONERROR
            );
            WSACleanup();
            return 1;
        }
        printf("\n\x1b[32m[✔] Все зависимости успешно установлены!\x1b[0m\n\n");
    }

    // Подбор свободного порта (по умолчанию 3000)
    int port = 3000;
    while (tcp_port_open(port) && port < 3030) {
        port++;
    }

    wchar_t portStr[16];
    _snwprintf(portStr, 16, L"%d", port);
    SetEnvironmentVariableW(L"PORT", portStr);
    SetEnvironmentVariableW(L"HOST", L"0.0.0.0");

    // Создаём Job Object, чтобы закрытие лаунчера автоматически завершало Node-сервер
    g_jobObject = CreateJobObjectW(NULL, NULL);
    if (g_jobObject) {
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION info;
        memset(&info, 0, sizeof(info));
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        SetInformationJobObject(g_jobObject, JobObjectExtendedLimitInformation, &info, sizeof(info));
    }

    printf("\x1b[36m[*] Запускаю ядро VortexPvE на порту %d...\x1b[0m\n", port);

    wchar_t cmdLine[MAX_PATH * 3];
    _snwprintf(cmdLine, MAX_PATH * 3, L"\"%s\" src\\server.js", nodePath);

    STARTUPINFOW si;
    PROCESS_INFORMATION pi;
    memset(&si, 0, sizeof(si));
    memset(&pi, 0, sizeof(pi));
    si.cb = sizeof(si);

    if (!CreateProcessW(NULL, cmdLine, NULL, NULL, FALSE, 0, NULL, projectRoot, &si, &pi)) {
        printf("\x1b[31m[✘] Ошибка запуска node.exe (код %lu)\x1b[0m\n", GetLastError());
        WSACleanup();
        return 1;
    }

    g_childProcess = pi.hProcess;
    if (g_jobObject) {
        AssignProcessToJobObject(g_jobObject, pi.hProcess);
    }
    CloseHandle(pi.hThread);

    // Ожидаем готовности HTTP-сервера (до 15 сек)
    bool ready = false;
    for (int i = 0; i < 75; i++) {
        if (WaitForSingleObject(g_childProcess, 0) == WAIT_OBJECT_0) {
            break;
        }
        if (tcp_port_open(port)) {
            ready = true;
            break;
        }
        Sleep(200);
    }

    wchar_t urlMain[128];
    wchar_t urlHud[160];
    _snwprintf(urlMain, 128, L"http://localhost:%d", port);
    _snwprintf(urlHud, 160, L"http://localhost:%d/overlay.html?obs=1", port);

    if (ready) {
        printf("\n\x1b[1;32m[✔] VortexPvE готов к работе!\x1b[0m\n");
        printf("    \x1b[96m➜ Клиент / Панель:\x1b[0m  http://localhost:%d\n", port);
        printf("    \x1b[95m➜ OBS Studio HUD:\x1b[0m   http://localhost:%d/overlay.html?obs=1\n\n", port);
        printf("\x1b[90m  Управление: [A] Окно клиента  |  [O] Браузер  |  [H] OBS HUD  |  [Q] Выход\x1b[0m\n\n");

        // Открываем сразу как красивое отдельное окно приложения (Edge/Chrome --app) или в браузере
        if (!open_as_desktop_app(urlMain)) {
            open_in_browser(urlMain);
        }
    } else {
        printf("\x1b[31m[✘] Сервер не успел ответить. Проверьте лог выше.\x1b[0m\n");
    }

    // Главный цикл управления с горячими клавишами
    while (!g_shouldExit) {
        if (WaitForSingleObject(g_childProcess, 150) == WAIT_OBJECT_0) {
            printf("\n\x1b[33m[!] Процесс сервера VortexPvE завершён.\x1b[0m\n");
            break;
        }
        if (_kbhit()) {
            int ch = _getch();
            if (ch == 'q' || ch == 'Q' || ch == 27) {
                printf("\n\x1b[33m[*] Останавливаю VortexPvE...\x1b[0m\n");
                break;
            } else if (ch == 'a' || ch == 'A') {
                if (!open_as_desktop_app(urlMain)) open_in_browser(urlMain);
            } else if (ch == 'o' || ch == 'O') {
                open_in_browser(urlMain);
            } else if (ch == 'h' || ch == 'H') {
                open_in_browser(urlHud);
            }
        }
    }

    stop_child_server();
    WSACleanup();
    return 0;
}
