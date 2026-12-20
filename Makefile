ifeq ($(firstword $(MAKECMDGOALS)),article)
# Make treats the title as extra goals. Pass it as data and ignore those goals.
export TITLE := $(wordlist 2,$(words $(MAKECMDGOALS)),$(MAKECMDGOALS))

.PHONY: article
article:
	@node scripts/new-article.mjs

%:
	@:
else
.PHONY: help setup server drafts build production
help:
	@echo 'make setup              Install dependencies and the PaperMod theme'
	@echo 'make article "My Title" Start a new article branch and Markdown draft'
	@echo 'make server             Preview drafts at http://localhost:1313'
	@echo 'make drafts             List draft posts'
	@echo 'make build              Build the site in public/'
	@echo 'make production         Build locally with the production URL'

setup:
	git submodule update --init --recursive
	npm install

server:
	npm run server

drafts:
	@drafts=$$(npm run --silent hugo -- list drafts) && \
		printf '%s\n' "$$drafts" | awk -F, 'NR > 1 {print $$1} END {if (NR == 1) print "No drafts."}'

build:
	npm run build

production:
	npm run build:production
endif
