# thefinalartefact.xyz

Source for [The Final Artefact](https://www.thefinalartefact.xyz), my personal blog, built with Hugo and the PaperMod theme.

I write about the software I build and the tools I use: R and Python workflows, data science and BI, Shiny apps, and data pipelines. There are also notes on Docker, Git, editors and command-line tools, plus the occasional review or experiment.

## Writing a post

Run `make setup` once after cloning. To start a post from the current commit, run

```sh
make article "Data as Concepts"
make server
```

`make article` creates and checks out `article/data-as-concepts` and
writes `content/post/YYYY-MM-DD-data-as-concepts/index.md` using today's local date.
The file stays untracked until you add it. Preview the draft at
<http://localhost:1313/post/data-as-concepts/> and set `draft: false` when ready to publish.

For titles containing `=` or starting with a dash, use `make article TITLE="1 + 1 = 2"`.

Run `make` for the command list, `make drafts` to list drafts, `make build` for a
local build or `make production` to build locally with the production URL.
