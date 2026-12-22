#include <QApplication>
#include <QLocalServer>
#include <QLocalSocket>
#include <QTextStream>

#include "window.h"

namespace {

QString serverName() {
#ifdef Q_OS_LINUX
    return "steadyhand-" + qEnvironmentVariable("USER");
#else
    return "steadyhand";
#endif
}

/** Passes a command to the copy that is already running. Returns false if there is none. */
bool sendToRunning(const QString& command) {
    QLocalSocket socket;
    socket.connectToServer(serverName());
    if (!socket.waitForConnected(500)) return false;
    socket.write(command.toUtf8() + '\n');
    socket.waitForBytesWritten(500);
    if (socket.waitForReadyRead(1000)) QTextStream(stdout) << socket.readAll();
    return true;
}

}  // namespace

int main(int argc, char** argv) {
#ifdef Q_OS_LINUX
    // Through X11 the window looks and works the same on every desktop; Wayland desktops run it too.
    if (qEnvironmentVariableIsEmpty("QT_QPA_PLATFORM")) qputenv("QT_QPA_PLATFORM", "xcb");
#endif
    QApplication app(argc, argv);
    app.setApplicationName("SteadyHand");
    app.setApplicationVersion(STEADYHAND_VERSION);
    app.setOrganizationName("SteadyHand");
    app.setOrganizationDomain("sohamkhrt.github.io");
    app.setDesktopFileName("steadyhand");
    app.setQuitOnLastWindowClosed(false);
    app.setWindowIcon(QIcon(":/steadyhand.png"));

    const QStringList commands{"toggle", "auto-click", "quit", "show", "status"};
    QString command = app.arguments().value(1);
    if (command.startsWith("--")) command.remove(0, 2);
    if (!command.isEmpty() && !commands.contains(command)) {
        QTextStream(stderr) << "Usage: steadyhand [--toggle | --auto-click | --quit | --show | --status]\n";
        return 2;
    }
    if (sendToRunning(command.isEmpty() ? "show" : command)) return 0;
    if (command == "quit" || command == "status") {
        QTextStream(stdout) << "SteadyHand is not running\n";
        return 1;
    }

    Window window;
    QLocalServer server;
    server.setSocketOptions(QLocalServer::UserAccessOption);
    QLocalServer::removeServer(serverName());  // left behind by a crash
    server.listen(serverName());
    QObject::connect(&server, &QLocalServer::newConnection, &window, [&] {
        QLocalSocket* socket = server.nextPendingConnection();
        QObject::connect(socket, &QLocalSocket::disconnected, socket, &QObject::deleteLater);
        QObject::connect(socket, &QLocalSocket::readyRead, &window, [&window, socket] {
            if (!socket->canReadLine()) return;
            const QString reply = window.command(QString::fromUtf8(socket->readLine()).trimmed());
            socket->write(reply.toUtf8() + '\n');
            socket->disconnectFromServer();
        });
    });
    window.show();
    if (!command.isEmpty() && command != "show") window.command(command);
    return app.exec();
}
