// Multi-finger tap probe for a Set board (full deck, trials, Find all); run.sh runs it.
// Each burst is one synthesized event record with one pointer path per finger, so the cards get
// concurrent touches with separate touch ids, in one touch event or staggered: what real fingers
// send, and what Maestro's one-at-a-time taps cannot.
//
// Environment (run.sh passes it):
//   BUNDLE_ID  the installed app to drive
//   LINK       optional link that opens a board in a fresh launch; without it the board on screen is used
//   PER        bursts per mode (default 2)
//   MODES      comma list of stagger/hold/jitter/kind/aim (default below)
//     stagger  ms between one finger landing and the next (0: all in one touch event)
//     hold     ms each finger stays down
//     jitter   points each finger slides while down
//     kind     set (three cards of a set), miss (three cards of no set), pair (two cards of a set)
//     aim      c: card centers. g: 3pt outside the card, in the gap toward the board's center: the
//              second finger off the card's top or bottom edge, the others off its left or right one.
//              r, b, l, t: 3pt outside that edge of the card, for every finger. For a card on the
//              board's edge that point is over the HUD, the found strip or the margin.
#import <XCTest/XCTest.h>

static NSString *const kDefaultModes = @"0/100/0/set/c,25/100/0/set/c,0/100/0/set/g,25/120/6/set/g,"
                                       @"0/100/0/set/b,0/100/0/set/t,0/100/0/miss/c,0/100/0/pair/c";

// Private XCTest classes: the public API taps one point at a time.
@interface XCPointerEventPath : NSObject
- (instancetype)initForTouchAtPoint:(CGPoint)point offset:(NSTimeInterval)offset;
- (void)moveToPoint:(CGPoint)point atOffset:(NSTimeInterval)offset;
- (void)liftUpAtOffset:(NSTimeInterval)offset;
@end
@interface XCSynthesizedEventRecord : NSObject
- (instancetype)initWithName:(NSString *)name interfaceOrientation:(long long)orientation;
- (void)addPointerEventPath:(XCPointerEventPath *)path;
- (BOOL)synthesizeWithError:(NSError **)error;
@end

/** What the screen shows, read from the accessibility tree by testID. */
@interface Snap : NSObject
@property NSMutableDictionary<NSNumber *, NSValue *> *frames; // board card id -> frame on screen
@property NSMutableSet<NSNumber *> *selected;
@property NSMutableArray<NSNumber *> *found; // found-strip card ids, three per found set
@property BOOL notice, lockout, pause;
@end
@implementation Snap
- (instancetype)init {
  if ((self = [super init])) {
    _frames = [NSMutableDictionary new];
    _selected = [NSMutableSet new];
    _found = [NSMutableArray new];
  }
  return self;
}
@end

// A card id is four base-3 digits; three cards are a set when every digit sums to 0 mod 3.
static BOOL isSet(int a, int b, int c) {
  for (int k = 0; k < 4; k++, a /= 3, b /= 3, c /= 3)
    if ((a % 3 + b % 3 + c % 3) % 3) return NO;
  return YES;
}
static NSString *setKey(NSArray<NSNumber *> *cards) {
  return [[cards sortedArrayUsingSelector:@selector(compare:)] componentsJoinedByString:@","];
}
static BOOL validMode(NSArray<NSString *> *m) {
  return m.count == 5 && [@[@"set", @"miss", @"pair"] containsObject:m[3]] &&
    [@[@"c", @"g", @"r", @"b", @"l", @"t"] containsObject:m[4]];
}

@interface Tap : XCTestCase
@end
@implementation Tap

- (void)walk:(id<XCUIElementSnapshot>)node inBoard:(BOOL)inBoard into:(Snap *)snap {
  NSString *i = node.identifier;
  // Only the board's own cards: drills and Settings previews also use card-<id>.
  if ([i isEqualToString:@"board"]) {
    inBoard = YES;
  } else if (inBoard && [i hasPrefix:@"card-"] && i.length > 5 && isdigit([i characterAtIndex:5])) {
    NSNumber *card = @([i substringFromIndex:5].intValue);
    snap.frames[card] = [NSValue valueWithCGRect:node.frame];
    if (node.selected) [snap.selected addObject:card];
  } else if ([i hasPrefix:@"found-card-"]) {
    [snap.found addObject:@([i substringFromIndex:11].intValue)];
  } else if ([i isEqualToString:@"game-notice"]) {
    snap.notice = YES;
  } else if ([i isEqualToString:@"lockout-overlay"]) {
    snap.lockout = YES;
  } else if ([i isEqualToString:@"pause-cover"]) {
    snap.pause = YES;
  }
  for (id<XCUIElementSnapshot> child in node.children) [self walk:child inBoard:inBoard into:snap];
}

/** Nil when the app does not answer (it crashed or was closed), so a dead app never reads as an empty board. */
- (Snap *)snap:(XCUIApplication *)app {
  id<XCUIElementSnapshot> root = [app snapshotWithError:nil];
  if (!root) return nil;
  Snap *snap = [Snap new];
  [self walk:root inBoard:NO into:snap];
  return snap;
}

- (void)testTap {
  self.continueAfterFailure = NO;
  NSDictionary<NSString *, NSString *> *env = NSProcessInfo.processInfo.environment;
  XCTAssertTrue(env[@"BUNDLE_ID"].length, @"BUNDLE_ID is not set");
  NSArray<NSString *> *modes =
    [env[@"MODES"].length ? env[@"MODES"] : kDefaultModes componentsSeparatedByString:@","];
  for (NSString *mode in modes) XCTAssertTrue(validMode([mode componentsSeparatedByString:@"/"]), @"bad mode '%@'", mode);
  int per = env[@"PER"].length ? env[@"PER"].intValue : 2;
  int planned = per * (int)modes.count;
  XCTAssertGreaterThan(planned, 0, @"PER must be positive");

  XCUIApplication *app = [[XCUIApplication alloc] initWithBundleIdentifier:env[@"BUNDLE_ID"]];
  if (env[@"LINK"].length) {
    // A fresh launch, so the link opens a new game. The system opens it: -[XCUIApplication openURL:]
    // waits for an accessibility load that this app never reports.
    [app terminate];
    [XCUIDevice.sharedDevice.system openURL:[NSURL URLWithString:env[@"LINK"]]];
    // iOS may ask whether to open a custom-scheme link in the app, and the app's first launch on a
    // simulator asks about notifications; either prompt would cover the board.
    XCUIElement *prompt = [[[XCUIApplication alloc] initWithBundleIdentifier:@"com.apple.springboard"].buttons
      matchingPredicate:[NSPredicate predicateWithFormat:@"label == 'Open' OR label BEGINSWITH 'Don'"]].firstMatch;
    for (int i = 0; i < 2 && [prompt waitForExistenceWithTimeout:3]; i++) [prompt tap];
  }
  Snap *b = nil;
  for (int i = 0; i < 60 && (b = [self snap:app]).frames.count < 3; i++) [NSThread sleepForTimeInterval:0.5];
  XCTAssertGreaterThanOrEqual(b.frames.count, 3, @"no board on screen");
  // The game refuses a set claimed in its first 400 ms.
  [NSThread sleepForTimeInterval:1];

  int ok = 0, total = 0;
  NSString *stopped = nil;
  // A pool per burst: each one reads the whole accessibility tree two or three times.
  for (int n = 0; n < planned; n++) @autoreleasepool {
    NSString *mode = modes[n / per];
    NSArray<NSString *> *m = [mode componentsSeparatedByString:@"/"];
    double stagger = m[0].doubleValue / 1000, hold = m[1].doubleValue / 1000, jitter = m[2].doubleValue;
    BOOL miss = [m[3] isEqualToString:@"miss"];
    int fingers = [m[3] isEqualToString:@"pair"] ? 2 : 3;
    unichar aim = [m[4] characterAtIndex:0];

    b = [self snap:app];

    // A leftover overlay must not count as this burst's result or block selection clearing.
    for (int i = 0; i < 10 && (b.lockout || b.notice || b.pause); i++) {
      [NSThread sleepForTimeInterval:0.5];
      b = [self snap:app];
    }
    if (b.lockout || b.notice || b.pause) {
      stopped = @"lockout, notice or pause did not clear";
      break;
    }

    // Leftovers from a pair burst or a failed one: clear them so every burst starts with nothing selected.
    if (b.selected.count) {
      XCUIElementQuery *all = [app descendantsMatchingType:XCUIElementTypeAny];
      for (NSNumber *card in b.selected) [[all matchingIdentifier:[NSString stringWithFormat:@"card-%@", card]].firstMatch tap];
      [NSThread sleepForTimeInterval:0.6];
      b = [self snap:app];
    }
    NSArray<NSNumber *> *ids = [b.frames.allKeys sortedArrayUsingSelector:@selector(compare:)];
    if (ids.count < 3) stopped = b ? @"no board on screen" : @"the app does not answer";
    else if (b.selected.count) stopped = @"could not clear the selection";
    if (stopped) break;

    NSMutableSet<NSString *> *foundKeys = [NSMutableSet set];
    for (NSUInteger i = 0; i + 2 < b.found.count; i += 3) [foundKeys addObject:setKey([b.found subarrayWithRange:NSMakeRange(i, 3)])];
    NSMutableArray *fresh = [NSMutableArray array], *again = [NSMutableArray array], *misses = [NSMutableArray array];
    for (NSUInteger i = 0; i < ids.count; i++)
      for (NSUInteger j = i + 1; j < ids.count; j++)
        for (NSUInteger k = j + 1; k < ids.count; k++) {
          NSArray *triple = @[ids[i], ids[j], ids[k]];
          if (!isSet(ids[i].intValue, ids[j].intValue, ids[k].intValue)) [misses addObject:triple];
          else [[foundKeys containsObject:setKey(triple)] ? again : fresh addObject:triple];
        }
    // Claiming a fixed board's last set ends the game, so keep one set unfound and claim found ones
    // again. A found strip marks a fixed board; before its first find it still holds several sets.
    BOOL fixedBoard = b.found.count > 0;
    NSArray<NSArray<NSNumber *> *> *pool =
      miss ? misses : (fresh.count > 1 || (fresh.count == 1 && !fixedBoard)) ? fresh : again;
    if (!pool.count) {
      stopped = [NSString stringWithFormat:@"the board has no %@ to tap", miss ? @"non-set" : @"set"];
      break;
    }
    BOOL reclaim = pool == again;
    NSArray<NSNumber *> *pick = pool[(n * (miss ? 7 : 1)) % pool.count];

    CGRect board = CGRectNull;
    for (NSValue *frame in b.frames.allValues) board = CGRectUnion(board, frame.CGRectValue);
    XCSynthesizedEventRecord *record =
      [[NSClassFromString(@"XCSynthesizedEventRecord") alloc] initWithName:@"multi-finger tap" interfaceOrientation:1];
    for (int t = 0; t < fingers; t++) {
      CGRect f = b.frames[pick[t]].CGRectValue;
      CGPoint p = CGPointMake(CGRectGetMidX(f), CGRectGetMidY(f));
      unichar side = aim;
      if (aim == 'g') side = t == 1 ? (p.y < CGRectGetMidY(board) ? 'b' : 't') : (p.x < CGRectGetMidX(board) ? 'r' : 'l');
      if (side == 'r') p.x = CGRectGetMaxX(f) + 3;
      else if (side == 'l') p.x = CGRectGetMinX(f) - 3;
      else if (side == 'b') p.y = CGRectGetMaxY(f) + 3;
      else if (side == 't') p.y = CGRectGetMinY(f) - 3;
      double start = t * stagger;
      XCPointerEventPath *path = [[NSClassFromString(@"XCPointerEventPath") alloc] initForTouchAtPoint:p offset:start];
      if (jitter > 0) {
        double dx = (t == 1 ? -1 : 1) * jitter, dy = (t == 2 ? -1 : 1) * jitter * 0.6;
        [path moveToPoint:CGPointMake(p.x + dx / 2, p.y + dy / 2) atOffset:start + hold * 0.35];
        [path moveToPoint:CGPointMake(p.x + dx, p.y + dy) atOffset:start + hold * 0.7];
      }
      [path liftUpAtOffset:start + hold];
      [record addPointerEventPath:path];
    }
    NSError *error = nil;
    BOOL sent = [record synthesizeWithError:&error];
    [NSThread sleepForTimeInterval:0.15];
    Snap *a = [self snap:app];

    NSMutableString *cards = [NSMutableString string];
    int stuck = 0, gone = 0;
    for (int t = 0; t < fingers; t++) {
      BOOL on = [a.selected containsObject:pick[t]], left = !a.frames[pick[t]];
      stuck += on;
      gone += left;
      // Logs each card's rect from before the burst, in finger order, so a screen recording of the
      // run can be scored for the video frame in which each finger's ring first shows.
      CGRect f = b.frames[pick[t]].CGRectValue;
      [cards appendFormat:@" %@:%@@%.1f,%.1f,%.1f,%.1f", pick[t],
                          on ? @"SEL" : left ? @"gone" : @"-", f.origin.x, f.origin.y,
                          f.size.width, f.size.height];
    }
    int newFound = (int)a.found.count - (int)b.found.count, extra = (int)a.selected.count - stuck;
    // Two fingers leave both cards selected. Three fingers leave none: a miss locks the board, a set
    // already found shows the notice, and a fresh set joins the found strip (fixed board) or leaves the
    // board, which then refills or shrinks by at most three, so a screen with no board fails.
    BOOL good = sent && a && extra == 0 &&
      (fingers == 2 ? stuck == 2
       : miss ? stuck == 0 && a.lockout
       : reclaim ? stuck == 0 && a.notice && newFound == 0
       : stuck == 0 && (newFound == 3 || (newFound == 0 && gone == 3 && a.frames.count + 3 >= b.frames.count)));
    total++;
    ok += good;
    NSLog(@"TAP %@ mode=%@ pick=%@%@ found+%d gone=%d extra=%d notice=%d lockout=%d pause=%d %@", good ? @"OK  " : @"FAIL",
          mode, miss ? @"miss" : reclaim ? @"again" : @"fresh", cards, newFound, gone, extra, a.notice, a.lockout, a.pause,
          a ? (error ?: @"") : @"the app does not answer");
    // Wait out the lockout (also when the snapshot came before its overlay), or the notice and the take animation.
    [NSThread sleepForTimeInterval:(a.lockout || miss) ? 3.6 : 1.6];
  }
  if (stopped) NSLog(@"TAP stopped: %@", stopped);
  NSLog(@"TAP summary %d/%d bursts ok, %d planned", ok, total, planned);
  XCTAssertNil(stopped, @"stopped early: %@", stopped);
  XCTAssertEqual(ok, total, @"a burst did not register every finger");
}
@end
