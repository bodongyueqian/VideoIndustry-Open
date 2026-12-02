/**
 * Window 模块测试
 */

// Mock Electron 的 BrowserWindow
jest.mock('electron', () => ({
  app: {
    quit: jest.fn(),
  },
  BrowserWindow: {
    getFocusedWindow: jest.fn(),
  },
}));

const { app, BrowserWindow } = require('electron');
const { toggleFullscreen, getFullscreenStatus, quitApp } = require('../handlers/window');

describe('Window Handler', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('should toggle fullscreen when window exists', () => {
    const mockWindow = {
      isFullScreen: jest.fn().mockReturnValue(false),
      setFullScreen: jest.fn(),
    };
    BrowserWindow.getFocusedWindow.mockReturnValue(mockWindow);

    const result = toggleFullscreen();

    expect(mockWindow.setFullScreen).toHaveBeenCalledWith(true);
    expect(result).toHaveProperty('isFullScreen');
  });

  test('should quit app', () => {
    const result = quitApp();
    expect(app.quit).toHaveBeenCalled();
    expect(result).toEqual({ success: true });
  });

  test('should return current fullscreen status', () => {
    const mockWindow = {
      isFullScreen: jest.fn().mockReturnValue(true),
    };
    BrowserWindow.getFocusedWindow.mockReturnValue(mockWindow);

    const result = getFullscreenStatus();

    expect(result).toEqual({ isFullScreen: true });
  });
});

