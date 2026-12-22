#import <ApplicationServices/ApplicationServices.h>
int main(){ printf("hold %d\n", CGAssociateMouseAndMouseCursorPosition(false)); fflush(stdout); CFRunLoopRunInMode(kCFRunLoopDefaultMode, 100, false); }
