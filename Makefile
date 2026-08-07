.PHONY: help setup build test serve clean

help:
	@echo "make setup   install Python and Ruby dependencies"
	@echo "make build   validate _data and compile assets/data/game.json"
	@echo "make test    run the TAP content test suite"
	@echo "make serve   build data, then run Jekyll at http://127.0.0.1:4000/dragon-tamer/"
	@echo "make clean   remove generated data and the Jekyll site"

setup:
	python3 -m pip install -r requirements.txt
	bundle install

build:
	python3 tools/build_data.py

test:
	python3 tools/test_data.py

serve: build
	bundle exec jekyll serve --livereload

clean:
	rm -rf _site .jekyll-cache assets/data/game.json
