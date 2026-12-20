---
title: Automatically Updating Neovim Plugins
author: Konrad Zdeb
date: '2025-03-28'
slug: nvim-autoupdate
categories:
  - Developer Tooling
tags:
  - lua
  - vim
  - nvim
---

After years with Vim, I moved to Neovim and started using [lazy.nvim](https://github.com/folke/lazy.nvim) to manage my plugins. As I added more of them, I found myself running `:Lazy update` almost every time I opened the editor.

![The lazy.nvim plugin manager](images/lazy_image.png)

## When to update

I quite like the idea of updating plugins when I switch to another application. Neovim already has an event for that, [`FocusLost`](https://neovim.io/doc/user/autocmd.html#FocusLost).

There are two separate jobs here. The [lazy.nvim checker](https://lazy.folke.io/configuration) periodically looks for updates. The autocommand below asks if the checker has already found any. That saves making a network request every time I switch windows.

First, add the following field to the options table in your existing `require("lazy").setup(...)` call.

```lua
checker = { enabled = true, notify = false },
```

## Auto-updating plugins

I use LazyVim, so the following goes in `lua/config/autocmds.lua` under my Neovim configuration directory. You can find yours with `:echo stdpath('config')`. If you configure lazy.nvim yourself, load this code after setup.

```lua
local group = vim.api.nvim_create_augroup("plugin_updates", { clear = true })
local updating = false

vim.api.nvim_create_autocmd("User", {
  group = group,
  pattern = "LazyUpdatePre",
  callback = function()
    updating = true
  end,
})

vim.api.nvim_create_autocmd("User", {
  group = group,
  pattern = "LazyUpdate",
  callback = function()
    updating = false
  end,
})

vim.api.nvim_create_autocmd("FocusLost", {
  group = group,
  callback = function()
    if not updating and require("lazy.status").has_updates() then
      require("lazy").update({ show = false })
    end
  end,
})
```

The two [lazy.nvim events](https://lazy.folke.io/usage) keep track of an update in progress. If I switch back to Neovim and leave again while Git is still fetching changes, the second `FocusLost` does nothing.

There is a trade-off. An update can change `lazy-lock.json` and run plugin build steps while I am working. I keep the lockfile in Git so I can review the changes. To go back to a known set of versions, restore the previous lockfile, run `:Lazy restore` and restart Neovim. If you prefer to review updates first, enable notifications and leave out the autocommand.
